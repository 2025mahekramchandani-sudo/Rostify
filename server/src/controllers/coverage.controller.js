const Roster = require('../models/Roster');
const RosterEntry = require('../models/RosterEntry');
const ConflictRecord = require('../models/ConflictRecord');
const Employee = require('../models/Employee');
const ResourceAllocation = require('../models/ResourceAllocation');
const { asyncHandler } = require('../utils/helpers');
const { badRequest, notFound } = require('../utils/errors');
const { scopedPod } = require('../utils/scope');
const { loadContext } = require('../services/context.service');
const { buildCoverage } = require('../services/coverage.service');
const { summarize } = require('../services/validation.service');
const audit = require('../services/audit.service');

async function resolveRoster(month, rosterId) {
  if (rosterId) return Roster.findById(rosterId).lean();
  if (!/^\d{4}-\d{2}$/.test(month || '')) throw badRequest('A month (YYYY-MM) or rosterId is required.');
  return (
    (await Roster.findOne({ month, status: 'published' }).sort({ version: -1 }).lean()) ||
    (await Roster.findOne({ month }).sort({ version: -1 }).lean())
  );
}

const coverage = asyncHandler(async (req, res) => {
  const roster = await resolveRoster(req.query.month, req.query.rosterId);
  if (!roster) return res.json({ roster: null, coverage: null, conflicts: [], conflictSummary: null });

  const podId = scopedPod(req.user, req.query.pod);
  const ctx = await loadContext(roster.month);
  let entries = await RosterEntry.find({ roster: roster._id }).lean();
  let conflicts = await ConflictRecord.find({ roster: roster._id, status: 'open' })
    .populate('employee', 'name empId')
    .populate('process', 'code name')
    .populate('brand', 'code name')
    .sort({ severity: 1, date: 1 })
    .lean();

  if (podId) {
    const employees = await Employee.find({ pod: podId }).select('_id').lean();
    const podEmployeeIds = new Set(employees.map((employee) => String(employee._id)));
    const allocations = await ResourceAllocation.find({ status: 'active', employee: { $in: [...podEmployeeIds] } }).select('process').lean();
    const podProcessIds = new Set(allocations.map((allocation) => String(allocation.process)));
    entries = entries.filter((entry) => podEmployeeIds.has(String(entry.employee)));
    conflicts = conflicts.filter((item) => {
      if (item.employee) return podEmployeeIds.has(String(item.employee._id || item.employee));
      return podProcessIds.has(String(item.process?._id || item.process));
    });
  }

  const built = buildCoverage(ctx, entries, ctx.dates);
  const scopedProcessIds = podId
    ? new Set(entries.filter((entry) => entry.status === 'working').map((entry) => String(entry.process)))
    : null;
  let processes = built.processes;
  if (scopedProcessIds) {
    const allocations = await ResourceAllocation.find({ status: 'active' }).select('process').lean();
    processes = built.processes.filter((process) => scopedProcessIds.has(String(process.processId)));
    // If the pod has no working assignments at all, still show processes its members are allocated to.
    if (!processes.length) {
      const podMembers = await Employee.find({ pod: podId }).select('_id').lean();
      const podAllocations = await ResourceAllocation.find({ status: 'active', employee: { $in: podMembers.map((m) => m._id) } }).select('process').lean();
      const ids = new Set(podAllocations.map((a) => String(a.process)));
      processes = built.processes.filter((process) => ids.has(String(process.processId)));
    }
  }

  const requiredShifts = processes.reduce((sum, item) => sum + item.required, 0);
  const filledShifts = processes.reduce((sum, item) => sum + item.filled, 0);
  const gaps = processes.reduce((sum, item) => sum + item.gaps, 0);

  res.json({
    roster: {
      id: roster._id,
      month: roster.month,
      version: roster.version,
      status: roster.status,
      generatedAt: roster.generatedAt,
      publishedAt: roster.publishedAt,
      summary: roster.summary,
    },
    coverage: {
      summary: {
        ...built.summary,
        requiredShifts,
        filledShifts,
        gaps,
        pct: requiredShifts ? Math.round((filledShifts / requiredShifts) * 1000) / 10 : 100,
        processes: processes.length,
      },
      processes,
      brands: built.brands,
      days: built.days,
    },
    conflicts,
    conflictSummary: summarize(conflicts),
  });
});

const acknowledge = asyncHandler(async (req, res) => {
  const conflict = await ConflictRecord.findById(req.params.id);
  if (!conflict) throw notFound('Conflict not found');
  conflict.status = req.body.status === 'open' ? 'open' : 'acknowledged';
  conflict.resolvedAt = conflict.status === 'acknowledged' ? new Date() : null;
  conflict.resolvedBy = conflict.status === 'acknowledged' ? req.user._id : null;
  await conflict.save();
  await audit.record({
    actor: req.user,
    action: `conflict.${conflict.status}`,
    entityType: 'ConflictRecord',
    entityId: conflict._id,
    entityLabel: `${conflict.conflictId} · ${conflict.type}`,
    after: { status: conflict.status },
    roster: conflict.roster,
    ip: req.ip,
  });
  res.json({ conflict });
});

module.exports = { coverage, acknowledge };
