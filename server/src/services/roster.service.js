const Roster = require('../models/Roster');
const RosterEntry = require('../models/RosterEntry');
const ConflictRecord = require('../models/ConflictRecord');
const RosterSuggestion = require('../models/RosterSuggestion');
const Employee = require('../models/Employee');
const ProcessModel = require('../models/Process');
const Brand = require('../models/Brand');
const { loadContext, isOnLeave, availabilityOverride, allocationOn } = require('./context.service');
const { runScheduler } = require('./scheduler.service');
const { buildCoverage } = require('./coverage.service');
const { validate, summarize } = require('./validation.service');
const { isProcessOperating } = require('./calendar.service');
const { monthDates, monthOf, isDateStr, weekday } = require('../utils/dates');
const { badRequest, notFound, conflict } = require('../utils/errors');
const audit = require('./audit.service');

const ENTRY_POPULATE = [
  { path: 'employee', select: 'name empId designation pod status' },
  { path: 'process', select: 'code name brand' },
  { path: 'brand', select: 'code name' },
];

async function nextVersion(month) {
  const latest = await Roster.findOne({ month }).sort({ version: -1 }).lean();
  return latest ? latest.version + 1 : 1;
}

async function latestRoster(month) {
  return Roster.findOne({ month }).sort({ version: -1 });
}

async function syncConflicts(rosterId, conflicts) {
  const existing = await ConflictRecord.find({ roster: rosterId }).lean();
  const existingByKey = new Map(existing.map((item) => [item.key, item]));
  const incomingKeys = new Set(conflicts.map((item) => item.key));

  const operations = conflicts.map((item) => ({
    updateOne: {
      filter: { roster: rosterId, key: item.key },
      update: {
        $set: {
          ...item,
          roster: rosterId,
          status: 'open',
          resolvedAt: null,
          resolvedBy: null,
          detectedAt: new Date(),
        },
      },
      upsert: true,
    },
  }));

  if (operations.length) await ConflictRecord.bulkWrite(operations);

  const stale = existing.filter((item) => !incomingKeys.has(item.key) && item.status === 'open');
  if (stale.length) {
    await ConflictRecord.updateMany(
      { _id: { $in: stale.map((item) => item._id) } },
      { $set: { status: 'resolved', resolvedAt: new Date() } }
    );
  }

  return {
    created: conflicts.filter((item) => !existingByKey.has(item.key)).length,
    resolved: stale.length,
    open: conflicts.length,
  };
}

async function buildSummary(rosterId, coverage, conflictList, entries, unsatisfied = 0) {
  const counts = summarize(conflictList);
  return {
    employees: new Set(entries.map((entry) => String(entry.employee))).size,
    assignments: entries.filter((entry) => entry.status === 'working').length,
    coveragePct: coverage.summary.pct,
    critical: counts.critical,
    warnings: counts.warnings,
    unsatisfied,
    requiredShifts: coverage.summary.requiredShifts,
    filledShifts: coverage.summary.filledShifts,
  };
}

async function generateRoster({ month, user, ip, sourceSimulation = null }) {
  if (!/^\d{4}-\d{2}$/.test(month || '')) throw badRequest('A valid month (YYYY-MM) is required');
  const dates = monthDates(month);

  // Version is allocated before the open draft is removed, so replacement drafts keep incrementing.
  const version = await nextVersion(month);

  const existingDraft = await Roster.findOne({ month, status: { $in: ['draft', 'validated'] } });
  if (existingDraft) {
    await RosterEntry.deleteMany({ roster: existingDraft._id });
    await ConflictRecord.deleteMany({ roster: existingDraft._id });
    await Roster.deleteOne({ _id: existingDraft._id });
  }

  const roster = await Roster.create({
    month,
    version,
    status: 'draft',
    generatedBy: user?._id || null,
    generatedAt: new Date(),
    sourceSimulation,
    notes: '',
  });

  const ctx = await loadContext(month);
  const result = runScheduler(ctx, { dates });
  const coverage = buildCoverage(ctx, result.entries, dates);
  const conflicts = validate(ctx, result.entries);

  const docs = result.entries.map((entry) => ({
    roster: roster._id,
    date: entry.date,
    employee: entry.employee,
    status: entry.status,
    brand: entry.brand || null,
    process: entry.process || null,
    workloadUnits: entry.workloadUnits || 0,
    source: entry.source || 'engine',
    note: entry.note || '',
  }));
  await RosterEntry.insertMany(docs, { ordered: false });
  await syncConflicts(roster._id, conflicts);

  roster.summary = await buildSummary(roster._id, coverage, conflicts, result.entries, result.unsatisfied.length);
  roster.engineNotes = result.notes;
  roster.status = 'validated';
  roster.validatedAt = new Date();
  await roster.save();

  await audit.record({
    actor: user,
    action: 'roster.generate',
    entityType: 'Roster',
    entityId: roster._id,
    entityLabel: `${month} v${version}`,
    after: roster.summary,
    meta: { unsatisfied: result.unsatisfied.length, engineNotes: result.notes },
    roster: roster._id,
    ip,
  });

  return {
    roster,
    unsatisfied: result.unsatisfied,
    engineNotes: result.notes,
    conflicts: conflicts.filter((item) => item.severity === 'critical').slice(0, 20),
    coverage: coverage.summary,
  };
}

async function getRosterDetail(rosterId, { podId = null } = {}) {
  const roster = await Roster.findById(rosterId).lean();
  if (!roster) throw notFound('Roster not found');

  let entries = await RosterEntry.find({ roster: roster._id })
    .populate(ENTRY_POPULATE)
    .sort({ date: 1, status: 1 })
    .lean();

  if (podId) {
    const employees = await Employee.find({ pod: podId }).select('_id').lean();
    const allowed = new Set(employees.map((employee) => String(employee._id)));
    entries = entries.filter((entry) => allowed.has(String(entry.employee?._id || entry.employee)));
  }

  const conflicts = await ConflictRecord.find({ roster: roster._id })
    .populate('employee', 'name empId')
    .populate('process', 'code name')
    .populate('brand', 'code name')
    .sort({ severity: 1, date: 1 })
    .lean();

  const suggestions = await RosterSuggestion.find({ roster: roster._id })
    .populate('employee', 'name empId')
    .sort({ createdAt: -1 })
    .lean();

  return { roster, entries, conflicts, suggestions };
}

async function revalidateRoster(rosterId, actor, ip) {
  const roster = await Roster.findById(rosterId);
  if (!roster) throw notFound('Roster not found');

  const entries = await RosterEntry.find({ roster: roster._id }).lean();
  const ctx = await loadContext(roster.month);
  const conflicts = validate(ctx, entries);
  const coverage = buildCoverage(ctx, entries, ctx.dates);
  const sync = await syncConflicts(roster._id, conflicts);

  roster.summary = await buildSummary(roster._id, coverage, conflicts, entries);
  roster.status = roster.status === 'published' ? 'published' : 'validated';
  roster.validatedAt = new Date();
  await roster.save();

  if (actor) {
    await audit.record({
      actor,
      action: 'roster.validate',
      entityType: 'Roster',
      entityId: roster._id,
      entityLabel: `${roster.month} v${roster.version}`,
      after: { critical: roster.summary.critical, warnings: roster.summary.warnings },
      roster: roster._id,
      ip,
    });
  }

  return { roster, conflicts, coverage, sync };
}

async function publishRoster(rosterId, actor, ip) {
  const { roster, conflicts } = await revalidateRoster(rosterId, actor, ip);
  if (roster.status === 'published') return { roster, alreadyPublished: true };

  const critical = conflicts.filter((item) => item.severity === 'critical');
  const rules = await require('../models/OperatingRule').get();
  if (critical.length && rules.blockPublishOnCritical) {
    throw conflict(
      `Roster cannot be published: ${critical.length} critical conflict(s) must be resolved first.`,
      { conflicts: critical.slice(0, 10) }
    );
  }

  await Roster.updateMany(
    { month: roster.month, status: 'published', _id: { $ne: roster._id } },
    { $set: { status: 'archived' } }
  );
  roster.status = 'published';
  roster.publishedAt = new Date();
  roster.publishedBy = actor?._id || null;
  await roster.save();

  await audit.record({
    actor,
    action: 'roster.publish',
    entityType: 'Roster',
    entityId: roster._id,
    entityLabel: `${roster.month} v${roster.version}`,
    after: { status: 'published', summary: roster.summary },
    roster: roster._id,
    ip,
  });

  return { roster, alreadyPublished: false };
}

async function validateManualAssignment(ctx, roster, { employeeId, processId, date, ignoreEntryId = null }) {
  const employee = ctx.employeeById.get(String(employeeId));
  const process = ctx.processById.get(String(processId));
  if (!employee) throw badRequest('Employee not found');
  if (!process) throw badRequest('Process not found');
  if (employee.status !== 'active') throw badRequest(`${employee.name} is inactive and cannot be scheduled.`);
  if (process.status !== 'active') throw badRequest(`${process.code} is inactive.`);
  const brand = ctx.brandById.get(String(process.brand));
  if (!brand || brand.status !== 'active') throw badRequest('The process brand is inactive.');

  if (!isDateStr(date) || monthOf(date) !== roster.month) {
    throw badRequest(`Date must fall inside ${roster.month}.`);
  }
  if (isOnLeave(ctx, employeeId, date)) {
    const leave = isOnLeave(ctx, employeeId, date);
    throw conflict(`${employee.name} is on approved ${leave.leaveType} on ${date}.`);
  }
  const override = availabilityOverride(ctx, employeeId, date);
  if (override && override.available === false) {
    throw conflict(`${employee.name} is marked unavailable on ${date}${override.reason ? ` (${override.reason})` : ''}.`);
  }
  if (!isProcessOperating(process, brand, date, ctx.holidays)) {
    throw conflict(`${process.code} does not operate on ${date} (${brand.name} calendar).`);
  }
  if (!allocationOn(ctx, employeeId, processId, date)) {
    throw conflict(`${employee.name} has no active allocation to ${process.code}. Create the allocation first.`);
  }

  const entries = await RosterEntry.find({ roster: roster._id }).lean();
  const existingForSlot = entries.find(
    (entry) =>
      entry.status === 'working' &&
      String(entry.employee) === String(employeeId) &&
      String(entry.process) === String(processId) &&
      entry.date === date &&
      String(entry._id) !== String(ignoreEntryId)
  );
  if (existingForSlot) throw conflict(`${employee.name} is already assigned to ${process.code} on ${date}.`);

  const used = entries
    .filter(
      (entry) =>
        entry.status === 'working' &&
        String(entry.employee) === String(employeeId) &&
        entry.date === date &&
        String(entry._id) !== String(ignoreEntryId)
    )
    .reduce((sum, entry) => sum + (entry.workloadUnits || 0), 0);
  const units = process.workloadUnits || 4;
  const capacity = employee.maxDailyWorkload || 8;
  if (used + units > capacity) {
    throw conflict(
      `${employee.name} would use ${used + units}/${capacity} units on ${date}. Reduce another assignment first.`
    );
  }

  const sameDay = entries.filter(
    (entry) =>
      entry.status === 'working' &&
      String(entry.employee) === String(employeeId) &&
      entry.date === date
  );
  const shiftClash = sameDay.some((entry) => {
    const other = ctx.processById.get(String(entry.process));
    return (
      other?.shiftStart &&
      other?.shiftEnd &&
      process.shiftStart &&
      process.shiftEnd &&
      process.shiftStart < other.shiftEnd &&
      other.shiftStart < process.shiftEnd
    );
  });
  if (shiftClash) throw conflict('This assignment overlaps an existing shift for the employee.');

  return { employee, process, brand, units };
}

async function upsertEntry(rosterId, payload, actor, ip) {
  const roster = await Roster.findById(rosterId);
  if (!roster) throw notFound('Roster not found');
  if (roster.status === 'published') {
    throw conflict('Published rosters are immutable. Create a new draft version to make changes.');
  }
  if (roster.status === 'archived') throw conflict('Archived rosters cannot be edited.');

  const { date, employee: employeeId, status = 'working', process: processId, note = '' } = payload;
  if (!isDateStr(date) || monthOf(date) !== roster.month) throw badRequest(`Date must fall inside ${roster.month}.`);
  const employee = await Employee.findById(employeeId);
  if (!employee) throw badRequest('Employee not found');
  if (employee.status !== 'active') throw badRequest(`${employee.name} is inactive and cannot be scheduled.`);

  const ctx = await loadContext(roster.month);
  let saved = null;

  if (status === 'working') {
    const validated = await validateManualAssignment(ctx, roster, { employeeId, processId, date });
    await RosterEntry.deleteMany({
      roster: roster._id,
      employee: employeeId,
      date,
      status: { $ne: 'working' },
    });
    const existing = await RosterEntry.findOne({
      roster: roster._id,
      employee: employeeId,
      date,
      process: processId,
      status: 'working',
    });
    if (existing) {
      existing.workloadUnits = validated.units;
      existing.source = 'manual';
      existing.note = note;
      existing.createdBy = actor?._id || null;
      await existing.save();
      saved = existing;
    } else {
      saved = await RosterEntry.create({
        roster: roster._id,
        employee: employeeId,
        date,
        status: 'working',
        brand: validated.brand._id,
        process: validated.process._id,
        workloadUnits: validated.units,
        source: 'manual',
        note,
        createdBy: actor?._id || null,
      });
    }
  } else {
    if (!['weekly_off', 'leave', 'holiday', 'unassigned'].includes(status)) {
      throw badRequest('Unsupported status.');
    }
    if (status === 'leave' && !isOnLeave(ctx, employeeId, date)) {
      throw badRequest('Use Leave Management to record approved leave. Manual leave overrides are not allowed.');
    }
    await RosterEntry.deleteMany({ roster: roster._id, employee: employeeId, date });
    saved = await RosterEntry.create({
      roster: roster._id,
      employee: employeeId,
      date,
      status,
      brand: null,
      process: null,
      workloadUnits: 0,
      source: 'manual',
      note,
      createdBy: actor?._id || null,
    });
  }

  const validation = await revalidateRoster(rosterId, actor, ip);
  await audit.record({
    actor,
    action: 'roster.entry.change',
    entityType: 'RosterEntry',
    entityId: saved._id,
    entityLabel: `${employee.name} · ${date}`,
    after: { status: saved.status, process: saved.process, workloadUnits: saved.workloadUnits },
    meta: { roster: roster._id, note },
    roster: roster._id,
    ip,
  });

  return {
    entry: saved,
    critical: validation.roster.summary.critical,
    warnings: validation.roster.summary.warnings,
    conflicts: validation.conflicts.filter((item) => item.severity === 'critical').slice(0, 5),
    coverage: validation.coverage.summary,
  };
}

async function deleteEntry(rosterId, entryId, actor, ip) {
  const roster = await Roster.findById(rosterId);
  if (!roster) throw notFound('Roster not found');
  if (roster.status === 'published') throw conflict('Published rosters are immutable.');

  const entry = await RosterEntry.findOne({ _id: entryId, roster: roster._id }).populate('employee', 'name');
  if (!entry) throw notFound('Roster entry not found');

  await RosterEntry.deleteOne({ _id: entry._id });
  if (entry.status === 'working') {
    const remaining = await RosterEntry.countDocuments({
      roster: roster._id,
      employee: entry.employee?._id || entry.employee,
      date: entry.date,
    });
    if (!remaining) {
      await RosterEntry.create({
        roster: roster._id,
        employee: entry.employee?._id || entry.employee,
        date: entry.date,
        status: 'unassigned',
        workloadUnits: 0,
        source: 'manual',
      });
    }
  }

  const validation = await revalidateRoster(rosterId, actor, ip);
  await audit.record({
    actor,
    action: 'roster.entry.remove',
    entityType: 'RosterEntry',
    entityId: entry._id,
    entityLabel: `${entry.employee?.name || 'Employee'} · ${entry.date}`,
    before: { status: entry.status, process: entry.process },
    roster: roster._id,
    ip,
  });

  return {
    critical: validation.roster.summary.critical,
    warnings: validation.roster.summary.warnings,
    coverage: validation.coverage.summary,
  };
}

async function revalidateMonthRosters(month, actor, ip, { includePublished = true } = {}) {
  const query = { month };
  if (!includePublished) query.status = { $in: ['draft', 'validated'] };
  const rosters = await Roster.find(query).select('_id').lean();
  const results = [];
  for (const item of rosters) {
    try {
      const result = await revalidateRoster(item._id, actor, ip);
      results.push({ rosterId: item._id, critical: result.roster.summary.critical });
    } catch (error) {
      results.push({ rosterId: item._id, error: error.message });
    }
  }
  return results;
}

async function listRosters({ month = null, status = null } = {}) {
  const query = {};
  if (month) query.month = month;
  if (status) query.status = status;
  return Roster.find(query).sort({ month: -1, version: -1 }).lean();
}

async function createSuggestion({ rosterId, date = '', employee = null, type = 'other', message }, actor) {
  const roster = await Roster.findById(rosterId);
  if (!roster) throw notFound('Roster not found');
  if (!message?.trim()) throw badRequest('A suggestion message is required.');
  const suggestion = await RosterSuggestion.create({
    roster: roster._id,
    date,
    employee,
    type,
    message: message.trim(),
    createdBy: actor?._id,
    createdByName: actor?.name || '',
  });
  await audit.record({
    actor,
    action: 'roster.suggestion.create',
    entityType: 'RosterSuggestion',
    entityId: suggestion._id,
    entityLabel: `${roster.month} · ${type}`,
    after: { message: suggestion.message, date },
    roster: roster._id,
  });
  return suggestion;
}

async function reviewSuggestion(id, { status, reviewNote = '' }, actor) {
  if (!['accepted', 'rejected'].includes(status)) throw badRequest('Status must be accepted or rejected.');
  const suggestion = await RosterSuggestion.findById(id);
  if (!suggestion) throw notFound('Suggestion not found');
  suggestion.status = status;
  suggestion.reviewNote = reviewNote;
  suggestion.reviewedBy = actor?._id || null;
  await suggestion.save();
  await audit.record({
    actor,
    action: `roster.suggestion.${status}`,
    entityType: 'RosterSuggestion',
    entityId: suggestion._id,
    entityLabel: suggestion.message.slice(0, 80),
    after: { status, reviewNote },
    roster: suggestion.roster,
  });
  return suggestion;
}

module.exports = {
  generateRoster,
  nextRosterVersion: nextVersion,
  getRosterDetail,
  revalidateRoster,
  publishRoster,
  upsertEntry,
  deleteEntry,
  revalidateMonthRosters,
  listRosters,
  latestRoster,
  createSuggestion,
  reviewSuggestion,
  syncConflicts,
};
