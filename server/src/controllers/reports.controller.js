const Roster = require('../models/Roster');
const RosterEntry = require('../models/RosterEntry');
const Employee = require('../models/Employee');
const LeaveRequest = require('../models/LeaveRequest');
const ResourceAllocation = require('../models/ResourceAllocation');
const AuditLog = require('../models/AuditLog');
const { asyncHandler } = require('../utils/helpers');
const { badRequest } = require('../utils/errors');
const { scopedPod } = require('../utils/scope');
const { loadContext } = require('../services/context.service');
const { buildCoverage } = require('../services/coverage.service');
const { monthLabel } = require('../utils/dates');

function csv(rows) {
  return `\uFEFF${rows
    .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n')}`;
}

async function buildReport({ month, user, podId: requestedPod = null }) {
  if (!/^\d{4}-\d{2}$/.test(month || '')) throw badRequest('A month (YYYY-MM) is required.');
  const podId = scopedPod(user, requestedPod);
  const roster =
    (await Roster.findOne({ month, status: 'published' }).sort({ version: -1 }).lean()) ||
    (await Roster.findOne({ month, status: { $in: ['validated', 'draft'] } }).sort({ version: -1 }).lean());

  const ctx = await loadContext(month);
  const employees = podId
    ? await Employee.find({ pod: podId }).populate('pod', 'name code').sort({ empId: 1 }).lean()
    : await Employee.find({}).populate('pod', 'name code').sort({ empId: 1 }).lean();
  const employeeIds = new Set(employees.map((employee) => String(employee._id)));

  let entries = roster ? await RosterEntry.find({ roster: roster._id }).lean() : [];
  if (podId) entries = entries.filter((entry) => employeeIds.has(String(entry.employee)));

  const coverage = buildCoverage(ctx, entries, ctx.dates);

  const leaveRows = await LeaveRequest.find({
    startDate: { $lte: `${month}-31` },
    endDate: { $gte: `${month}-01` },
    employee: { $in: [...employeeIds] },
  })
    .populate('employee', 'name empId')
    .sort({ startDate: 1 })
    .lean();

  const byEmployee = new Map();
  for (const entry of entries) {
    const id = String(entry.employee);
    if (!byEmployee.has(id)) {
      byEmployee.set(id, { assignments: 0, workingDays: 0, weeklyOffs: 0, leaveDays: 0, holidays: 0, unassigned: 0, units: 0, brands: new Set(), processes: new Set(), workedDates: new Set() });
    }
    const row = byEmployee.get(id);
    if (entry.status === 'working') {
      row.assignments += 1;
      row.units += entry.workloadUnits || 0;
      row.workedDates.add(entry.date);
      row.brands.add(String(entry.brand));
      row.processes.add(String(entry.process));
    } else if (entry.status === 'weekly_off') row.weeklyOffs += 1;
    else if (entry.status === 'leave') row.leaveDays += 1;
    else if (entry.status === 'holiday') row.holidays += 1;
    else row.unassigned += 1;
  }

  const utilisation = employees.map((employee) => {
    const row = byEmployee.get(String(employee._id)) || {};
    const brandNames = [...(row.brands || [])].map((id) => ctx.brandById.get(id)?.code || '').filter(Boolean);
    const processNames = [...(row.processes || [])].map((id) => {
      const process = ctx.processById.get(id);
      return process ? process.code : '';
    }).filter(Boolean);
    return {
      employeeId: String(employee._id),
      empId: employee.empId,
      name: employee.name,
      designation: employee.designation,
      pod: employee.pod?.name || '—',
      status: employee.status,
      weeklyOffPreference: employee.weeklyOffDays || [],
      maxDailyWorkload: employee.maxDailyWorkload,
      workingDays: (row.workedDates || new Set()).size,
      assignments: row.assignments || 0,
      weeklyOffs: row.weeklyOffs || 0,
      leaveDays: row.leaveDays || 0,
      holidays: row.holidays || 0,
      unassigned: row.unassigned || 0,
      workloadUnits: row.units || 0,
      brands: brandNames,
      processes: processNames,
    };
  });

  const leaveByType = {};
  for (const leave of leaveRows) {
    const key = `${leave.status}:${leave.leaveType}`;
    leaveByType[key] = (leaveByType[key] || 0) + leave.days;
  }

  const versions = (await Roster.find({ month }).select('version status publishedAt generatedAt summary').sort({ version: -1 }).lean());

  return {
    month,
    monthName: monthLabel(month),
    scope: podId ? { podId, label: 'Pod report' } : { label: 'Organisation report' },
    roster: roster
      ? { id: roster._id, version: roster.version, status: roster.status, generatedAt: roster.generatedAt, publishedAt: roster.publishedAt, summary: roster.summary }
      : null,
    versions,
    coverage: {
      summary: coverage.summary,
      brands: coverage.brands,
      processes: coverage.processes.map((process) => ({
        processId: process.processId,
        processCode: process.processCode,
        processName: process.processName,
        brandId: process.brandId,
        brandName: process.brandName,
        required: process.required,
        filled: process.filled,
        gaps: process.gaps,
        pct: process.pct,
        days: process.days,
      })),
      days: coverage.days,
    },
    utilisation,
    leaves: {
      total: leaveRows.length,
      pending: leaveRows.filter((leave) => leave.status === 'pending').length,
      approved: leaveRows.filter((leave) => leave.status === 'approved').length,
      byType: Object.entries(leaveByType).map(([key, days]) => {
        const [status, type] = key.split(':');
        return { status, type, days };
      }),
      rows: leaveRows,
    },
    entriesCount: entries.length,
  };
}

const summary = asyncHandler(async (req, res) => {
  const report = await buildReport({ month: req.query.month, user: req.user, podId: req.query.pod });
  res.json(report);
});

const audit = asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit || 100), 500);
  const query = {};
  if (req.query.entityType) query.entityType = req.query.entityType;
  if (req.query.action) query.action = new RegExp(`^${String(req.query.action).replace(/[^a-z_.]/gi, '')}`);
  if (req.query.from || req.query.to) {
    query.createdAt = {};
    if (req.query.from) query.createdAt.$gte = new Date(`${req.query.from}T00:00:00.000Z`);
    if (req.query.to) query.createdAt.$lte = new Date(`${req.query.to}T23:59:59.999Z`);
  }
  const logs = await AuditLog.find(query).sort({ createdAt: -1 }).limit(limit).lean();
  res.json({ logs });
});

const exportCsv = asyncHandler(async (req, res) => {
  const type = req.query.type || 'roster';
  const month = req.query.month;
  const label = monthLabel(month || '2026-01').replace(' ', '-').toLowerCase();
  let rows;
  if (type === 'employees') {
    const podId = scopedPod(req.user, req.query.pod);
    const employees = await Employee.find(podId ? { pod: podId } : {}).populate('pod', 'name').sort({ empId: 1 }).lean();
    rows = [['Employee ID', 'Name', 'Email', 'Designation', 'Pod', 'Status', 'Skills', 'Weekly Offs', 'Max Daily Units']];
    for (const e of employees) {
      rows.push([e.empId, e.name, e.email, e.designation, e.pod?.name || '', e.status, (e.skills || []).join('; '), (e.weeklyOffDays || []).join('; '), e.maxDailyWorkload]);
    }
  } else if (type === 'coverage') {
    const report = await buildReport({ month, user: req.user, podId: req.query.pod });
    rows = [['Date', 'Brand', 'Process', 'Required', 'Assigned', 'Status']];
    for (const process of report.coverage.processes) {
      for (const day of process.days) {
        if (day.status === 'closed') continue;
        rows.push([day.date, process.brandName, `${process.processCode} ${process.processName}`, day.required, day.assigned, day.status]);
      }
    }
  } else if (type === 'leaves') {
    const report = await buildReport({ month, user: req.user, podId: req.query.pod });
    rows = [['Employee', 'Employee ID', 'Leave Type', 'Start', 'End', 'Days', 'Status', 'Reason']];
    for (const leave of report.leaves.rows) {
      rows.push([leave.employee?.name || '', leave.employee?.empId || '', leave.leaveType, leave.startDate, leave.endDate, leave.days, leave.status, leave.reason]);
    }
  } else {
    if (!/^\d{4}-\d{2}$/.test(month || '')) throw badRequest('A month (YYYY-MM) is required.');
    const podId = scopedPod(req.user, req.query.pod);
    const roster =
      (await Roster.findOne({ month, status: 'published' }).sort({ version: -1 }).lean()) ||
      (await Roster.findOne({ month }).sort({ version: -1 }).lean());
    if (!roster) throw badRequest(`No roster exists for ${month}.`);
    const ctx = await loadContext(month);
    let entries = await RosterEntry.find({ roster: roster._id }).sort({ date: 1 }).lean();
    if (podId) {
      const ids = new Set((await Employee.find({ pod: podId }).select('_id').lean()).map((e) => String(e._id)));
      entries = entries.filter((entry) => ids.has(String(entry.employee)));
    }
    rows = [['Date', 'Employee', 'Employee ID', 'Pod', 'Status', 'Brand', 'Process', 'Workload Units', 'Source', 'Note']];
    for (const entry of entries) {
      const employee = ctx.employeeById.get(String(entry.employee));
      const brand = entry.brand ? ctx.brandById.get(String(entry.brand)) : null;
      const process = entry.process ? ctx.processById.get(String(entry.process)) : null;
      rows.push([
        entry.date,
        employee?.name || '',
        employee?.empId || '',
        ctx.podById.get(String(employee?.pod))?.name || '',
        entry.status,
        brand?.code || '',
        process?.code || '',
        entry.workloadUnits || 0,
        entry.source,
        entry.note || '',
      ]);
    }
  }

  const filename = `rostify-${type}-${label}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv(rows));
});

module.exports = { summary, audit, exportCsv, buildReport };
