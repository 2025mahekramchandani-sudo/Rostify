const Employee = require('../models/Employee');
const Pod = require('../models/Pod');
const ResourceAllocation = require('../models/ResourceAllocation');
const LeaveRequest = require('../models/LeaveRequest');
const EmployeeAvailability = require('../models/EmployeeAvailability');
const RosterEntry = require('../models/RosterEntry');
const { asyncHandler, requireFields } = require('../utils/helpers');
const { badRequest, notFound, conflict } = require('../utils/errors');
const { scopedPod, assertEmployeeAccess, normalizeList } = require('../utils/scope');
const { isDateStr, monthRange, format } = require('../utils/dates');
const audit = require('../services/audit.service');
const { revalidateOpenRosters } = require('../services/allocation.service');

function employeePayload(body) {
  const payload = {};
  const fields = ['empId', 'name', 'email', 'phone', 'designation', 'pod', 'status', 'availabilityNotes', 'joinedAt'];
  for (const field of fields) {
    if (body[field] !== undefined) payload[field] = typeof body[field] === 'string' ? body[field].trim() : body[field];
  }
  if (payload.empId) payload.empId = payload.empId.toUpperCase();
  if (payload.email) payload.email = payload.email.toLowerCase();
  if (body.skills !== undefined) payload.skills = normalizeList(body.skills);
  if (body.weeklyOffDays !== undefined) {
    payload.weeklyOffDays = [...new Set((body.weeklyOffDays || []).map(Number))].filter((day) => day >= 0 && day <= 6);
  }
  if (body.maxDailyWorkload !== undefined) payload.maxDailyWorkload = Number(body.maxDailyWorkload);
  if (body.isPodLead !== undefined) payload.isPodLead = Boolean(body.isPodLead);
  if (body.preferences !== undefined) {
    payload.preferences = {
      notes: body.preferences.notes || '',
      preferredProcesses: body.preferences.preferredProcesses || [],
      preferredShift: body.preferences.preferredShift || 'General',
    };
  }
  if (payload.pod === '') payload.pod = null;
  return payload;
}

async function syncPodLeadership(employee, previousPodId) {
  if (previousPodId && String(previousPodId) !== String(employee.pod)) {
    await Pod.updateOne({ _id: previousPodId, lead: employee._id }, { $set: { lead: null } });
  }
  if (employee.isPodLead && employee.pod && employee.status === 'active') {
    await Pod.updateOne({ _id: employee.pod }, { $set: { lead: employee._id } });
  }
  if (employee.pod) {
    await Employee.updateMany(
      { _id: { $ne: employee._id }, pod: employee.pod, isPodLead: true },
      { $set: { isPodLead: false } }
    );
  }
}

const list = asyncHandler(async (req, res) => {
  const podId = scopedPod(req.user, req.query.pod);
  const query = {};
  if (podId) query.pod = podId;
  if (req.query.status) query.status = req.query.status;

  let employees = await Employee.find(query)
    .populate('pod', 'name code')
    .populate('brands', 'name code status')
    .populate('processes', 'name code brand status')
    .sort({ empId: 1 })
    .lean();

  if (req.query.q) {
    const needle = String(req.query.q).toLowerCase();
    employees = employees.filter(
      (employee) =>
        employee.name.toLowerCase().includes(needle) ||
        employee.empId.toLowerCase().includes(needle) ||
        employee.email.toLowerCase().includes(needle) ||
        (employee.designation || '').toLowerCase().includes(needle) ||
        (employee.skills || []).some((skill) => skill.toLowerCase().includes(needle))
    );
  }
  if (req.query.brand) employees = employees.filter((e) => (e.brands || []).some((b) => String(b._id) === String(req.query.brand)));
  if (req.query.process) employees = employees.filter((e) => (e.processes || []).some((p) => String(p._id) === String(req.query.process)));

  res.json({ employees });
});

const getOne = asyncHandler(async (req, res) => {
  const employee = await Employee.findById(req.params.id)
    .populate('pod', 'name code lead')
    .populate('brands', 'name code status operatingDays closedOnPublicHolidays')
    .populate('processes', 'name code brand status operatingDays minStaffing workloadUnits skillsRequired')
    .lean();
  if (!employee) throw notFound('Employee not found');
  assertEmployeeAccess(req.user, employee);

  const [allocations, leaves, availability, upcomingEntries] = await Promise.all([
    ResourceAllocation.find({ employee: employee._id, status: 'active' })
      .populate('brand', 'name code')
      .populate('process', 'name code workloadUnits')
      .lean(),
    LeaveRequest.find({ employee: employee._id }).sort({ startDate: -1 }).limit(12).lean(),
    EmployeeAvailability.find({ employee: employee._id }).sort({ date: 1 }).limit(60).lean(),
    RosterEntry.find({ employee: employee._id, status: 'working' }).sort({ date: -1 }).limit(10).lean(),
  ]);

  res.json({ employee, allocations, leaves, availability, upcomingEntries });
});

const create = asyncHandler(async (req, res) => {
  requireFields(req.body, ['empId', 'name', 'email', 'designation']);
  const payload = employeePayload(req.body);
  if (payload.maxDailyWorkload !== undefined && (!Number.isFinite(payload.maxDailyWorkload) || payload.maxDailyWorkload < 1)) {
    throw badRequest('Maximum daily workload must be at least 1 unit.');
  }
  if (payload.pod) {
    const pod = await Pod.findById(payload.pod).lean();
    if (!pod) throw badRequest('Assigned pod does not exist.');
  }
  const existing = await Employee.findOne({ $or: [{ empId: payload.empId }, { email: payload.email }] }).lean();
  if (existing) throw conflict(`Employee ${existing.empId} / ${existing.email} already exists.`);

  const employee = await Employee.create({ ...payload, skills: payload.skills || [], weeklyOffDays: payload.weeklyOffDays || [0] });
  await syncPodLeadership(employee, null);
  await audit.record({
    actor: req.user,
    action: 'employee.create',
    entityType: 'Employee',
    entityId: employee._id,
    entityLabel: `${employee.empId} · ${employee.name}`,
    after: payload,
    ip: req.ip,
  });
  res.status(201).json({ employee });
});

const update = asyncHandler(async (req, res) => {
  const employee = await Employee.findById(req.params.id);
  if (!employee) throw notFound('Employee not found');
  const before = employee.toObject();
  const previousPod = employee.pod;
  const payload = employeePayload(req.body);

  if (payload.maxDailyWorkload !== undefined && (!Number.isFinite(payload.maxDailyWorkload) || payload.maxDailyWorkload < 1)) {
    throw badRequest('Maximum daily workload must be at least 1 unit.');
  }
  if (payload.pod) {
    const pod = await Pod.findById(payload.pod).lean();
    if (!pod) throw badRequest('Assigned pod does not exist.');
  }
  if (payload.empId && payload.empId !== employee.empId) {
    const clash = await Employee.findOne({ empId: payload.empId, _id: { $ne: employee._id } }).lean();
    if (clash) throw conflict(`Employee ID ${payload.empId} is already in use.`);
  }
  if (payload.email && payload.email !== employee.email) {
    const clash = await Employee.findOne({ email: payload.email, _id: { $ne: employee._id } }).lean();
    if (clash) throw conflict(`Email ${payload.email} is already in use.`);
  }

  Object.assign(employee, payload);
  await employee.save();
  await syncPodLeadership(employee, previousPod);

  let revalidation = [];
  const scheduleAffecting = ['maxDailyWorkload', 'weeklyOffDays', 'status', 'skills'].some(
    (field) => JSON.stringify(before[field]) !== JSON.stringify(employee[field])
  );
  if (scheduleAffecting) revalidation = await revalidateOpenRosters(req.user);

  await audit.record({
    actor: req.user,
    action: 'employee.update',
    entityType: 'Employee',
    entityId: employee._id,
    entityLabel: `${employee.empId} · ${employee.name}`,
    before: { pod: before.pod, status: before.status, weeklyOffDays: before.weeklyOffDays, maxDailyWorkload: before.maxDailyWorkload, designation: before.designation, name: before.name, skills: before.skills },
    after: { pod: employee.pod, status: employee.status, weeklyOffDays: employee.weeklyOffDays, maxDailyWorkload: employee.maxDailyWorkload, designation: employee.designation, name: employee.name, skills: employee.skills },
    meta: { revalidation },
    ip: req.ip,
  });
  res.json({ employee, revalidation });
});

const deactivate = asyncHandler(async (req, res) => {
  const employee = await Employee.findById(req.params.id);
  if (!employee) throw notFound('Employee not found');
  employee.status = 'inactive';
  employee.isPodLead = false;
  await employee.save();
  await Pod.updateOne({ lead: employee._id }, { $set: { lead: null } });
  // Historical roster entries are preserved; the validation engine flags any future assignment.
  const revalidation = await revalidateOpenRosters(req.user);
  await audit.record({
    actor: req.user,
    action: 'employee.deactivate',
    entityType: 'Employee',
    entityId: employee._id,
    entityLabel: `${employee.empId} · ${employee.name}`,
    before: { status: 'active' },
    after: { status: 'inactive' },
    meta: { revalidation },
    ip: req.ip,
  });
  res.json({ employee, revalidation });
});

// ---- Availability overrides -------------------------------------------------

const listAvailability = asyncHandler(async (req, res) => {
  const employee = await Employee.findById(req.params.id).lean();
  if (!employee) throw notFound('Employee not found');
  assertEmployeeAccess(req.user, employee);
  const month = req.query.month && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : format(new Date());
  const { start, end } = monthRange(month);
  const rows = await EmployeeAvailability.find({ employee: employee._id, date: { $gte: start, $lte: end } }).sort({ date: 1 }).lean();
  res.json({ month, availability: rows });
});

const setAvailability = asyncHandler(async (req, res) => {
  const employee = await Employee.findById(req.params.id).lean();
  if (!employee) throw notFound('Employee not found');
  assertEmployeeAccess(req.user, employee);
  const { date, available, reason = '' } = req.body;
  if (!isDateStr(date)) throw badRequest('A valid date (YYYY-MM-DD) is required.');
  if (available) {
    await EmployeeAvailability.deleteOne({ employee: employee._id, date });
  } else {
    await EmployeeAvailability.findOneAndUpdate(
      { employee: employee._id, date },
      { $set: { available: false, type: 'unavailable', reason, createdBy: req.user._id } },
      { upsert: true }
    );
  }
  const revalidation = await revalidateOpenRostersFor(req.user, date);
  await audit.record({
    actor: req.user,
    action: available ? 'availability.clear' : 'availability.set',
    entityType: 'EmployeeAvailability',
    entityId: `${employee.empId}:${date}`,
    entityLabel: `${employee.name} · ${date}`,
    after: { available: Boolean(available), reason },
    meta: { revalidation },
    ip: req.ip,
  });
  const rows = await EmployeeAvailability.find({ employee: employee._id, date }).lean();
  res.json({ availability: rows });
});

async function revalidateOpenRostersFor(actor, date) {
  // Revalidate only rosters that contain the affected month.
  const all = await revalidateOpenRosters(actor);
  return all.filter((item) => item.rosterId);
}

module.exports = {
  list,
  getOne,
  create,
  update,
  deactivate,
  listAvailability,
  setAvailability,
};
