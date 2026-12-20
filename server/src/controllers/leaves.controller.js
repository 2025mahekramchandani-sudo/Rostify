const LeaveRequest = require('../models/LeaveRequest');
const Employee = require('../models/Employee');
const { asyncHandler, requireFields } = require('../utils/helpers');
const { badRequest, notFound } = require('../utils/errors');
const { scopedPod, assertEmployeeAccess } = require('../utils/scope');
const leaveService = require('../services/leave.service');

const list = asyncHandler(async (req, res) => {
  const podId = scopedPod(req.user, req.query.pod);
  const leaves = await leaveService.listLeaves({
    status: req.query.status || undefined,
    employeeId: req.query.employee || undefined,
    podId: podId || undefined,
    month: req.query.month || undefined,
    from: req.query.from || undefined,
    to: req.query.to || undefined,
  });
  res.json({ leaves });
});

const create = asyncHandler(async (req, res) => {
  requireFields(req.body, ['employee', 'startDate', 'endDate']);
  const employee = await Employee.findById(req.body.employee).lean();
  if (!employee) throw badRequest('Employee not found');
  assertEmployeeAccess(req.user, employee);
  const payload = { ...req.body };
  // Pod leads can only raise requests; approval is a manager action.
  if (req.user.role !== 'manager') payload.status = 'pending';
  const leave = await leaveService.createLeave(payload, req.user);
  res.status(201).json({ leave });
});

const impact = asyncHandler(async (req, res) => {
  const leave = await LeaveRequest.findById(req.params.id).populate('employee', 'name pod').lean();
  if (!leave) throw notFound('Leave request not found');
  assertEmployeeAccess(req.user, leave.employee);
  const result = await leaveService.leaveImpact(req.params.id);
  res.json(result);
});

const approve = asyncHandler(async (req, res) => {
  const result = await leaveService.approveLeave(req.params.id, req.user, req.body?.note || '');
  res.json(result);
});

const reject = asyncHandler(async (req, res) => {
  const leave = await leaveService.rejectLeave(req.params.id, req.user, req.body?.note || '');
  res.json({ leave });
});

const cancel = asyncHandler(async (req, res) => {
  const leave = await leaveService.cancelLeave(req.params.id, req.user, req.body?.note || '');
  res.json({ leave });
});

const compOffs = asyncHandler(async (req, res) => {
  const podId = scopedPod(req.user, req.query.pod);
  const compOffs = await leaveService.listCompOffs({ podId: podId || undefined, employeeId: req.query.employee || undefined });
  res.json({ compOffs });
});

const createCompOff = asyncHandler(async (req, res) => {
  requireFields(req.body, ['employee', 'earnedOn']);
  const row = await leaveService.createCompOff(req.body, req.user);
  res.status(201).json({ compOff: row });
});

module.exports = { list, create, impact, approve, reject, cancel, compOffs, createCompOff };
