const ProcessModel = require('../models/Process');
const Brand = require('../models/Brand');
const ResourceAllocation = require('../models/ResourceAllocation');
const RosterEntry = require('../models/RosterEntry');
const { asyncHandler, requireFields } = require('../utils/helpers');
const { badRequest, notFound, conflict } = require('../utils/errors');
const { revalidateOpenRosters } = require('../services/allocation.service');
const { describeCalendar } = require('../services/calendar.service');
const audit = require('../services/audit.service');

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function normalizeDays(days) {
  return [...new Set((days || []).map(Number))].filter((day) => Number.isInteger(day) && day >= 0 && day <= 6).sort();
}

function normalizeByDay(map) {
  const out = {};
  for (const [key, value] of Object.entries(map || {})) {
    const day = Number(key);
    if (!Number.isInteger(day) || day < 0 || day > 6) continue;
    if (value === '' || value === null || value === undefined) continue;
    const num = Number(value);
    if (Number.isFinite(num) && num >= 0) out[String(day)] = num;
  }
  return out;
}

async function decorate(processes) {
  const processIds = processes.map((process) => process._id);
  const [brands, allocations, entryCounts] = await Promise.all([
    Brand.find({ _id: { $in: processes.map((process) => process.brand) } }).select('name code status operatingDays closedOnPublicHolidays resourceModel').lean(),
    ResourceAllocation.find({ process: { $in: processIds }, status: 'active' }).select('process employee brand workloadUnits').lean(),
    RosterEntry.aggregate([
      { $match: { status: 'working', process: { $in: processIds } } },
      { $group: { _id: '$process', assignments: { $sum: 1 } } },
    ]),
  ]);
  const brandById = new Map(brands.map((brand) => [String(brand._id), brand]));
  const countByProcess = new Map(entryCounts.map((row) => [String(row._id), row.assignments]));
  return processes.map((process) => {
    const brand = brandById.get(String(process.brand));
    const allocated = new Map();
    for (const allocation of allocations) {
      if (String(allocation.process) === String(process._id)) {
        allocated.set(String(allocation.employee), allocation.workloadUnits);
      }
    }
    return {
      ...process,
      brand: brand ? { _id: brand._id, name: brand.name, code: brand.code, status: brand.status } : process.brand,
      calendarLabel: describeCalendar(process),
      effectiveDays: (process.operatingDays || []).filter((day) => (brand?.operatingDays || []).includes(day)),
      brandClosedOnHolidays: brand?.closedOnPublicHolidays ?? true,
      allocatedCount: allocated.size,
      allocations: [...allocated.entries()].map(([employee, workloadUnits]) => ({ employee, workloadUnits })),
      totalAssignments: countByProcess.get(String(process._id)) || 0,
    };
  });
}

const list = asyncHandler(async (req, res) => {
  const query = {};
  if (req.query.brand) query.brand = req.query.brand;
  if (req.query.status) query.status = req.query.status;
  const processes = await ProcessModel.find(query).sort({ code: 1 }).lean();
  let decorated = await decorate(processes);
  const brandId = req.query.brandId;
  if (brandId) decorated = decorated.filter((process) => String(process.brand?._id || process.brand) === String(brandId));
  res.json({ processes: decorated });
});

const getOne = asyncHandler(async (req, res) => {
  const process = await ProcessModel.findById(req.params.id).lean();
  if (!process) throw notFound('Process not found');
  const [decorated] = await decorate([process]);
  const allocations = await ResourceAllocation.find({ process: process._id, status: { $ne: 'inactive' } })
    .populate('employee', 'name empId designation pod status')
    .populate('brand', 'name code')
    .lean();
  res.json({ process: decorated, allocations });
});

function validateBody(body, { partial = false } = {}) {
  if (!partial) requireFields(body, ['brand', 'code', 'name']);
  if (body.operatingDays !== undefined) {
    const days = normalizeDays(body.operatingDays);
    if (!days.length) throw badRequest('Select at least one operating day.');
    body.operatingDays = days;
  }
  if (body.minStaffing !== undefined) {
    const value = Number(body.minStaffing);
    if (!Number.isFinite(value) || value < 0 || value > 20) throw badRequest('Minimum staffing must be between 0 and 20.');
    body.minStaffing = value;
  }
  if (body.workloadUnits !== undefined) {
    const value = Number(body.workloadUnits);
    if (!Number.isFinite(value) || value < 1 || value > 24) throw badRequest('Workload units must be between 1 and 24.');
    body.workloadUnits = value;
  }
  if (body.minStaffingByDay !== undefined) body.minStaffingByDay = normalizeByDay(body.minStaffingByDay);
  const start = body.shiftStart || '';
  const end = body.shiftEnd || '';
  if ((start && !end) || (!start && end)) throw badRequest('Provide both shift start and shift end, or leave both empty.');
  if (start && end) {
    if (!TIME_RE.test(start) || !TIME_RE.test(end)) throw badRequest('Shift times must use HH:mm (24h).');
    if (start >= end) throw badRequest('Shift end must be after shift start.');
  }
}

const create = asyncHandler(async (req, res) => {
  validateBody(req.body);
  const brand = await Brand.findById(req.body.brand).lean();
  if (!brand) throw badRequest('Brand not found.');
  const code = String(req.body.code).toUpperCase().trim();
  if (await ProcessModel.findOne({ brand: brand._id, code }).lean()) {
    throw conflict(`Process ${code} already exists for ${brand.name}.`);
  }
  const process = await ProcessModel.create({
    brand: brand._id,
    code,
    name: req.body.name,
    description: req.body.description || '',
    status: req.body.status || 'active',
    operatingDays: req.body.operatingDays || [0, 1, 2, 3, 4, 5, 6],
    closedOnPublicHolidays: req.body.closedOnPublicHolidays ?? true,
    minStaffing: req.body.minStaffing ?? 1,
    minStaffingByDay: req.body.minStaffingByDay || {},
    skillsRequired: (req.body.skillsRequired || []).map((s) => String(s).trim()).filter(Boolean),
    workloadUnits: req.body.workloadUnits ?? 4,
    shiftStart: req.body.shiftStart || '',
    shiftEnd: req.body.shiftEnd || '',
    sla: req.body.sla || '',
  });
  const revalidation = await revalidateOpenRosters(req.user);
  await audit.record({
    actor: req.user,
    action: 'process.create',
    entityType: 'Process',
    entityId: process._id,
    entityLabel: `${brand.code} / ${process.code}`,
    after: { name: process.name, minStaffing: process.minStaffing, operatingDays: process.operatingDays, workloadUnits: process.workloadUnits },
    meta: { revalidation },
    ip: req.ip,
  });
  res.status(201).json({ process });
});

const update = asyncHandler(async (req, res) => {
  const process = await ProcessModel.findById(req.params.id);
  if (!process) throw notFound('Process not found');
  const before = process.toObject();
  validateBody(req.body, { partial: true });

  if (req.body.brand && String(req.body.brand) !== String(process.brand)) {
    const brand = await Brand.findById(req.body.brand).lean();
    if (!brand) throw badRequest('Brand not found.');
    const clash = await ProcessModel.findOne({ brand: brand._id, code: req.body.code ? String(req.body.code).toUpperCase() : process.code, _id: { $ne: process._id } }).lean();
    if (clash) throw conflict(`Process code already exists for ${brand.name}.`);
    process.brand = brand._id;
  }
  const fields = ['name', 'description', 'status', 'operatingDays', 'closedOnPublicHolidays', 'minStaffing', 'minStaffingByDay', 'workloadUnits', 'shiftStart', 'shiftEnd', 'sla'];
  for (const field of fields) {
    if (req.body[field] !== undefined) process[field] = req.body[field];
  }
  if (req.body.code !== undefined) process.code = String(req.body.code).toUpperCase().trim();
  if (req.body.skillsRequired !== undefined) {
    process.skillsRequired = (req.body.skillsRequired || []).map((s) => String(s).trim()).filter(Boolean);
  }
  await process.save();
  const revalidation = await revalidateOpenRosters(req.user);

  await audit.record({
    actor: req.user,
    action: 'process.update',
    entityType: 'Process',
    entityId: process._id,
    entityLabel: `${process.code} · ${process.name}`,
    before: { minStaffing: before.minStaffing, minStaffingByDay: before.minStaffingByDay, operatingDays: before.operatingDays, closedOnPublicHolidays: before.closedOnPublicHolidays, workloadUnits: before.workloadUnits, skillsRequired: before.skillsRequired, status: before.status },
    after: { minStaffing: process.minStaffing, minStaffingByDay: process.minStaffingByDay, operatingDays: process.operatingDays, closedOnPublicHolidays: process.closedOnPublicHolidays, workloadUnits: process.workloadUnits, skillsRequired: process.skillsRequired, status: process.status },
    meta: { revalidation },
    ip: req.ip,
  });
  res.json({ process, revalidation });
});

const deactivate = asyncHandler(async (req, res) => {
  const process = await ProcessModel.findById(req.params.id);
  if (!process) throw notFound('Process not found');
  process.status = 'inactive';
  await process.save();
  const revalidation = await revalidateOpenRosters(req.user);
  await audit.record({
    actor: req.user,
    action: 'process.deactivate',
    entityType: 'Process',
    entityId: process._id,
    entityLabel: `${process.code} · ${process.name}`,
    before: { status: 'active' },
    after: { status: 'inactive' },
    meta: { revalidation },
    ip: req.ip,
  });
  res.json({ process, revalidation });
});

module.exports = { list, getOne, create, update, deactivate };
