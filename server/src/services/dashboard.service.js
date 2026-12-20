const Employee = require('../models/Employee');
const Pod = require('../models/Pod');
const Brand = require('../models/Brand');
const ProcessModel = require('../models/Process');
const Roster = require('../models/Roster');
const RosterEntry = require('../models/RosterEntry');
const ConflictRecord = require('../models/ConflictRecord');
const LeaveRequest = require('../models/LeaveRequest');
const CompOff = require('../models/CompOff');
const ResourceAllocation = require('../models/ResourceAllocation');
const AuditLog = require('../models/AuditLog');
const { loadContext, isOnLeave } = require('./context.service');
const { buildCoverage } = require('./coverage.service');
const { monthOf } = require('../utils/dates');

/** All dashboard figures are derived from live collections and the current roster. */
async function getDashboard({ month, date, user }) {
  const isLead = user.role === 'pod_lead';
  const employeeQuery = isLead ? { pod: user.pod } : {};
  const employees = await Employee.find(employeeQuery)
    .populate('pod', 'name code')
    .lean();
  const activeEmployees = employees.filter((employee) => employee.status === 'active');
  const employeeIds = new Set(employees.map((employee) => String(employee._id)));

  const pods = await Pod.find(isLead ? { _id: user.pod } : {}).lean();
  const activePods = pods.filter((pod) => pod.status === 'active');

  const allocations = await ResourceAllocation.find({ status: 'active' }).lean();
  const scopedAllocations = isLead
    ? allocations.filter((allocation) => employeeIds.has(String(allocation.employee)))
    : allocations;
  const allocatedBrandIds = new Set(scopedAllocations.map((allocation) => String(allocation.brand)));
  const allocatedProcessIds = new Set(scopedAllocations.map((allocation) => String(allocation.process)));

  const brands = await Brand.find({ status: 'active' }).lean();
  const processes = (await ProcessModel.find({ status: 'active' }).populate('brand', 'name code status').lean()).filter(
    (process) => process.brand && process.brand.status === 'active'
  );
  const activeBrands = isLead ? brands.filter((brand) => allocatedBrandIds.has(String(brand._id))) : brands;
  const activeProcesses = isLead
    ? processes.filter((process) => allocatedProcessIds.has(String(process._id)))
    : processes;

  const roster =
    (await Roster.findOne({ month, status: 'published' }).sort({ version: -1 }).lean()) ||
    (await Roster.findOne({ month, status: { $in: ['validated', 'draft'] } }).sort({ version: -1 }).lean());

  let allEntries = roster ? await RosterEntry.find({ roster: roster._id }).lean() : [];
  const entries = isLead ? allEntries.filter((entry) => employeeIds.has(String(entry.employee))) : allEntries;

  const ctx = await loadContext(month);
  const scopedCtx = isLead
    ? { ...ctx, processes: ctx.processes.filter((process) => allocatedProcessIds.has(String(process._id))) }
    : ctx;
  const coverage = buildCoverage(scopedCtx, entries, ctx.dates);

  // Today's workforce
  const inMonth = monthOf(date) === month;
  let today = null;
  if (roster && inMonth) {
    const dayEntries = entries.filter((entry) => entry.date === date);
    const working = new Set(
      dayEntries.filter((entry) => entry.status === 'working').map((entry) => String(entry.employee))
    );
    const off = new Set(
      dayEntries.filter((entry) => entry.status === 'weekly_off').map((entry) => String(entry.employee))
    );
    const leave = new Set(
      dayEntries
        .filter((entry) => entry.status === 'leave' || entry.status === 'holiday')
        .map((entry) => String(entry.employee))
    );
    const notScheduled = activeEmployees.filter((employee) => {
      const id = String(employee._id);
      return !working.has(id) && !off.has(id) && !leave.has(id);
    });
    today = {
      working: working.size,
      weeklyOff: off.size,
      leave: leave.size,
      holiday: new Set(dayEntries.filter((entry) => entry.status === 'holiday').map((entry) => String(entry.employee))).size,
      notScheduled: notScheduled.length,
      total: activeEmployees.length,
      onLeaveByRequest: employees.filter((employee) => isOnLeave(ctx, employee._id, date)).length,
    };
  }

  const leaveQuery = { employee: { $in: [...employeeIds] } };
  const pendingLeaves = await LeaveRequest.countDocuments({ ...leaveQuery, status: 'pending' });
  const monthLeaves = await LeaveRequest.find({
    ...leaveQuery,
    status: { $in: ['approved', 'pending'] },
    startDate: { $lte: `${month}-31` },
    endDate: { $gte: `${month}-01` },
  })
    .populate('employee', 'name')
    .lean();

  const openConflicts = roster
    ? await ConflictRecord.find({ roster: roster._id, status: 'open' })
        .populate('employee', 'name empId')
        .populate('process', 'code name')
        .populate('brand', 'code name')
        .sort({ date: 1 })
        .lean()
    : [];

  const coverageGaps = coverage.summary.gaps;
  const gapRows = [];
  for (const process of coverage.processes) {
    for (const day of process.days) {
      if (day.status === 'understaffed' || day.status === 'none') {
        gapRows.push({
          date: day.date,
          processId: process.processId,
          process: `${process.processCode} · ${process.processName}`,
          brand: process.brandName,
          required: day.required,
          assigned: day.assigned,
          missing: day.required - day.assigned,
          type: day.status === 'none' ? 'no_coverage' : 'coverage_gap',
        });
      }
    }
  }
  gapRows.sort((a, b) => a.date.localeCompare(b.date) || a.process.localeCompare(b.process));
  const upcomingGaps = gapRows.filter((row) => row.date >= date);
  const upcomingIssues = (upcomingGaps.length ? upcomingGaps : gapRows).slice(0, 8);

  const podWorkload = new Map();
  const brandStaffing = new Map();
  const employeeById = new Map(employees.map((employee) => [String(employee._id), employee]));
  for (const entry of entries) {
    if (entry.status !== 'working') continue;
    const employee = employeeById.get(String(entry.employee));
    const podName = employee?.pod?.name || 'Unassigned';
    podWorkload.set(podName, (podWorkload.get(podName) || 0) + 1);
    const brandId = String(entry.brand);
    brandStaffing.set(brandId, (brandStaffing.get(brandId) || 0) + 1);
  }
  const brandById = new Map(brands.map((brand) => [String(brand._id), brand]));

  const leaveByType = new Map();
  for (const leave of monthLeaves) {
    leaveByType.set(leave.leaveType, (leaveByType.get(leave.leaveType) || 0) + leave.days);
  }

  const recentChanges = isLead
    ? []
    : await AuditLog.find({})
        .sort({ createdAt: -1 })
        .limit(10)
        .select('action entityType entityLabel actorName actorRole createdAt after')
        .lean();

  const compOffBalance = await CompOff.countDocuments({
    employee: { $in: [...employeeIds] },
    status: 'available',
  });

  return {
    scope: { role: user.role, pod: user.pod || null, month, date },
    stats: {
      activeEmployees: activeEmployees.length,
      totalEmployees: employees.length,
      activeBrands: activeBrands.length,
      activePods: activePods.length,
      activeProcesses: activeProcesses.length,
      today,
      pendingLeaveRequests: pendingLeaves,
      coverageGaps,
      openCritical: openConflicts.filter((item) => item.severity === 'critical').length,
      openWarnings: openConflicts.filter((item) => item.severity === 'warning').length,
      upcomingIssues: upcomingGaps.length,
      rosterPct: roster ? coverage.summary.pct : null,
      rosterStatus: roster?.status || null,
      rosterVersion: roster?.version || null,
      requiredShifts: coverage.summary.requiredShifts,
      filledShifts: coverage.summary.filledShifts,
      compOffBalance,
    },
    roster: roster
      ? { id: roster._id, status: roster.status, version: roster.version, month: roster.month, summary: roster.summary }
      : null,
    coverage: {
      summary: coverage.summary,
      brands: coverage.brands,
      processes: coverage.processes.map((process) => ({
        processId: process.processId,
        processCode: process.processCode,
        processName: process.processName,
        brandName: process.brandName,
        pct: process.pct,
        gaps: process.gaps,
        required: process.required,
        filled: process.filled,
      })),
      days: coverage.days,
    },
    todayBreakdown: today,
    workloadByPod: activePods
      .map((pod) => ({ name: pod.name, code: pod.code, shifts: podWorkload.get(pod.name) || 0 }))
      .sort((a, b) => a.code.localeCompare(b.code)),
    staffingByBrand: activeBrands
      .map((brand) => ({
        id: String(brand._id),
        name: brand.name,
        code: brand.code,
        resourceModel: brand.resourceModel,
        shifts: brandStaffing.get(String(brand._id)) || 0,
      }))
      .sort((a, b) => b.shifts - a.shifts || a.name.localeCompare(b.name)),
    leaveByType: [...leaveByType.entries()]
      .map(([type, days]) => ({ type, days }))
      .sort((a, b) => b.days - a.days),
    upcomingIssues,
    recentChanges,
    brandLookup: Object.fromEntries(brands.map((brand) => [String(brand._id), { name: brand.name, code: brand.code }])),
    employeesOnLeave: monthLeaves
      .filter((leave) => leave.status === 'approved')
      .slice(0, 12)
      .map((leave) => ({
        id: leave._id,
        employee: leave.employee?.name || 'Employee',
        leaveType: leave.leaveType,
        startDate: leave.startDate,
        endDate: leave.endDate,
        days: leave.days,
      })),
  };
}

module.exports = { getDashboard };
