const OperatingRule = require('../models/OperatingRule');
const User = require('../models/User');
const Pod = require('../models/Pod');
const Employee = require('../models/Employee');
const { asyncHandler, requireFields } = require('../utils/helpers');
const { badRequest, notFound } = require('../utils/errors');
const { revalidateOpenRosters } = require('../services/allocation.service');
const audit = require('../services/audit.service');

const getRules = asyncHandler(async (req, res) => {
  const rules = await OperatingRule.get();
  res.json({ rules });
});

const updateRules = asyncHandler(async (req, res) => {
  const rules = await OperatingRule.get();
  const before = rules.toObject();
  const numeric = {
    defaultMaxDailyWorkload: [1, 24],
    workdayUnits: [1, 24],
    minWeeklyOffs: [0, 3],
    maxConsecutiveWorkingDays: [1, 14],
    fairnessTolerancePct: [0, 200],
  };
  for (const [field, [min, max]] of Object.entries(numeric)) {
    if (req.body[field] === undefined) continue;
    const value = Number(req.body[field]);
    if (!Number.isFinite(value) || value < min || value > max) {
      throw badRequest(`${field} must be between ${min} and ${max}.`);
    }
    rules[field] = value;
  }
  for (const field of ['blockPublishOnCritical', 'requireSkillMatch', 'allowMultipleProcessesPerDay']) {
    if (req.body[field] !== undefined) rules[field] = Boolean(req.body[field]);
  }
  if (req.body.orgName !== undefined) rules.orgName = String(req.body.orgName).trim() || rules.orgName;
  if (req.body.timezone !== undefined) rules.timezone = String(req.body.timezone).trim();
  rules.updatedBy = req.user._id;
  await rules.save();

  const revalidation = await revalidateOpenRosters(req.user);

  await audit.record({
    actor: req.user,
    action: 'rules.update',
    entityType: 'OperatingRule',
    entityId: rules._id,
    entityLabel: 'Operating rules',
    before: {
      defaultMaxDailyWorkload: before.defaultMaxDailyWorkload,
      workdayUnits: before.workdayUnits,
      minWeeklyOffs: before.minWeeklyOffs,
      maxConsecutiveWorkingDays: before.maxConsecutiveWorkingDays,
      blockPublishOnCritical: before.blockPublishOnCritical,
      requireSkillMatch: before.requireSkillMatch,
      allowMultipleProcessesPerDay: before.allowMultipleProcessesPerDay,
      fairnessTolerancePct: before.fairnessTolerancePct,
    },
    after: {
      defaultMaxDailyWorkload: rules.defaultMaxDailyWorkload,
      workdayUnits: rules.workdayUnits,
      minWeeklyOffs: rules.minWeeklyOffs,
      maxConsecutiveWorkingDays: rules.maxConsecutiveWorkingDays,
      blockPublishOnCritical: rules.blockPublishOnCritical,
      requireSkillMatch: rules.requireSkillMatch,
      allowMultipleProcessesPerDay: rules.allowMultipleProcessesPerDay,
      fairnessTolerancePct: rules.fairnessTolerancePct,
    },
    meta: { revalidation },
    ip: req.ip,
  });
  res.json({ rules, revalidation });
});

const listUsers = asyncHandler(async (req, res) => {
  const users = await User.find({})
    .select('-passwordHash')
    .populate('pod', 'name code')
    .populate('employee', 'name empId')
    .sort({ role: 1, name: 1 })
    .lean();
  res.json({ users });
});

const createUser = asyncHandler(async (req, res) => {
  requireFields(req.body, ['name', 'email', 'password', 'role']);
  if (!['manager', 'pod_lead', 'employee'].includes(req.body.role)) {
    throw badRequest('Role must be manager, pod_lead or employee.');
  }
  if (String(req.body.password).length < 8) throw badRequest('Password must be at least 8 characters.');
  if (req.body.role === 'pod_lead' && !req.body.pod) throw badRequest('Pod lead accounts must be linked to a pod.');
  if (req.body.role === 'employee' && !req.body.employee) throw badRequest('Employee accounts must be linked to an employee.');
  let podId = req.body.pod || null;
  let employeeId = req.body.employee || null;
  if (req.body.role === 'pod_lead' && podId) {
    const pod = await Pod.findById(podId).lean();
    if (!pod) throw badRequest('Pod not found.');
  }
  if (req.body.role === 'employee') {
    const employee = await Employee.findById(employeeId).lean();
    if (!employee) throw badRequest('Employee not found.');
    podId = employee.pod || null;
  }
  const user = await User.create({
    name: req.body.name,
    email: String(req.body.email).toLowerCase().trim(),
    passwordHash: await User.hashPassword(req.body.password),
    role: req.body.role,
    pod: podId,
    employee: employeeId,
  });
  await audit.record({
    actor: req.user,
    action: 'user.create',
    entityType: 'User',
    entityId: user._id,
    entityLabel: user.email,
    after: { name: user.name, email: user.email, role: user.role, pod: user.pod, employee: user.employee },
    ip: req.ip,
  });
  res.status(201).json({ user: user.toSafeJSON() });
});

const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw notFound('User not found');
  const before = { name: user.name, role: user.role, pod: user.pod, active: user.active };
  if (req.body.name !== undefined) user.name = req.body.name;
  if (req.body.pod !== undefined) user.pod = req.body.pod || null;
  if (req.body.active !== undefined) user.active = Boolean(req.body.active);
  if (req.body.password) {
    if (String(req.body.password).length < 8) throw badRequest('Password must be at least 8 characters.');
    user.passwordHash = await User.hashPassword(String(req.body.password));
  }
  if (user.role === 'pod_lead' && !user.pod) throw badRequest('Pod lead accounts must be linked to a pod.');
  if (user.role === 'employee' && !user.employee) throw badRequest('Employee accounts must be linked to an employee.');
  if (String(user._id) === String(req.user._id) && !user.active) throw badRequest('You cannot deactivate your own account.');
  await user.save();
  await audit.record({
    actor: req.user,
    action: 'user.update',
    entityType: 'User',
    entityId: user._id,
    entityLabel: user.email,
    before,
    after: { name: user.name, role: user.role, pod: user.pod, active: user.active },
    meta: { passwordReset: Boolean(req.body.password) },
    ip: req.ip,
  });
  res.json({ user: user.toSafeJSON() });
});

module.exports = { getRules, updateRules, listUsers, createUser, updateUser };
