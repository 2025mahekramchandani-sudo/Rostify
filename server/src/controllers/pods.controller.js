const Pod = require('../models/Pod');
const Employee = require('../models/Employee');
const User = require('../models/User');
const ResourceAllocation = require('../models/ResourceAllocation');
const { asyncHandler, requireFields } = require('../utils/helpers');
const { badRequest, notFound, conflict } = require('../utils/errors');
const { scopedPod } = require('../utils/scope');
const audit = require('../services/audit.service');

async function decorate(pods) {
  const podIds = pods.map((pod) => pod._id);
  const [employees, allocations, users] = await Promise.all([
    Employee.find({ pod: { $in: podIds } }).select('name empId status pod isPodLead').lean(),
    ResourceAllocation.find({ status: 'active' })
      .populate('brand', 'name code')
      .select('employee brand pod status').lean(),
    User.find({ pod: { $in: podIds } }).select('name email role pod active').lean(),
  ]);
  const employeeById = new Map(employees.map((employee) => [String(employee._id), employee]));
  return pods.map((pod) => {
    const members = employees.filter((employee) => String(employee.pod) === String(pod._id));
    const active = members.filter((employee) => employee.status === 'active');
    const brands = new Map();
    for (const allocation of allocations) {
      const owner = employeeById.get(String(allocation.employee));
      if (!owner || String(owner.pod) !== String(pod._id)) continue;
      if (allocation.brand) brands.set(String(allocation.brand._id), allocation.brand);
    }
    return {
      ...pod,
      employeesCount: members.length,
      activeEmployees: active.length,
      brands: [...brands.values()],
      leadUser: users.find((user) => user.active) || null,
    };
  });
}

const list = asyncHandler(async (req, res) => {
  const podId = scopedPod(req.user, req.query.pod);
  const query = podId ? { _id: podId } : {};
  const pods = await Pod.find(query).populate('lead', 'name empId designation status').sort({ code: 1 }).lean();
  res.json({ pods: await decorate(pods) });
});

const getOne = asyncHandler(async (req, res) => {
  scopedPod(req.user, req.params.id);
  const pod = await Pod.findById(req.params.id).populate('lead', 'name empId designation email').lean();
  if (!pod) throw notFound('Pod not found');
  const [decorated] = await decorate([pod]);
  const employees = await Employee.find({ pod: pod._id })
    .populate('pod', 'name code')
    .sort({ empId: 1 })
    .lean();
  res.json({ pod: decorated, employees });
});

const create = asyncHandler(async (req, res) => {
  requireFields(req.body, ['code', 'name']);
  const code = String(req.body.code).toUpperCase().trim();
  const existing = await Pod.findOne({ code }).lean();
  if (existing) throw conflict(`Pod code ${code} is already in use.`);
  const pod = await Pod.create({
    code,
    name: req.body.name,
    description: req.body.description || '',
    focus: req.body.focus || '',
    status: req.body.status || 'active',
    lead: req.body.lead || null,
  });
  if (pod.lead) await assignLead(pod, pod.lead);
  await audit.record({
    actor: req.user,
    action: 'pod.create',
    entityType: 'Pod',
    entityId: pod._id,
    entityLabel: `${pod.code} · ${pod.name}`,
    after: { code: pod.code, name: pod.name, lead: pod.lead },
    ip: req.ip,
  });
  res.status(201).json({ pod });
});

async function assignLead(pod, leadId) {
  const lead = await Employee.findById(leadId);
  if (!lead) throw badRequest('Pod lead employee not found.');
  if (lead.status !== 'active') throw badRequest('An inactive employee cannot lead a pod.');
  await Employee.updateMany({ _id: { $ne: lead._id }, isPodLead: true, pod: pod._id }, { $set: { isPodLead: false } });
  lead.isPodLead = true;
  lead.pod = pod._id;
  await lead.save();
  pod.lead = lead._id;
  await pod.save();
}

const update = asyncHandler(async (req, res) => {
  const pod = await Pod.findById(req.params.id);
  if (!pod) throw notFound('Pod not found');
  const before = { name: pod.name, code: pod.code, lead: pod.lead, status: pod.status, description: pod.description };
  if (req.body.code && String(req.body.code).toUpperCase() !== pod.code) {
    const code = String(req.body.code).toUpperCase().trim();
    if (await Pod.findOne({ code, _id: { $ne: pod._id } }).lean()) throw conflict(`Pod code ${code} is already in use.`);
    pod.code = code;
  }
  if (req.body.name !== undefined) pod.name = req.body.name;
  if (req.body.description !== undefined) pod.description = req.body.description;
  if (req.body.focus !== undefined) pod.focus = req.body.focus;
  if (req.body.status !== undefined) pod.status = req.body.status;
  await pod.save();

  if (req.body.lead !== undefined) {
    if (req.body.lead) {
      await assignLead(pod, req.body.lead);
    } else {
      if (pod.lead) await Employee.updateOne({ _id: pod.lead }, { $set: { isPodLead: false } });
      pod.lead = null;
      await pod.save();
    }
  }

  await audit.record({
    actor: req.user,
    action: 'pod.update',
    entityType: 'Pod',
    entityId: pod._id,
    entityLabel: `${pod.code} · ${pod.name}`,
    before,
    after: { name: pod.name, code: pod.code, lead: pod.lead, status: pod.status, description: pod.description },
    ip: req.ip,
  });
  res.json({ pod });
});

const deactivate = asyncHandler(async (req, res) => {
  const pod = await Pod.findById(req.params.id);
  if (!pod) throw notFound('Pod not found');
  const activeEmployees = await Employee.countDocuments({ pod: pod._id, status: 'active' });
  if (activeEmployees > 0) {
    throw conflict(`Move or deactivate ${activeEmployees} active employee(s) before closing this pod.`);
  }
  pod.status = 'inactive';
  await pod.save();
  await audit.record({
    actor: req.user,
    action: 'pod.deactivate',
    entityType: 'Pod',
    entityId: pod._id,
    entityLabel: `${pod.code} · ${pod.name}`,
    before: { status: 'active' },
    after: { status: 'inactive' },
    ip: req.ip,
  });
  res.json({ pod });
});

module.exports = { list, getOne, create, update, deactivate };
