const Brand = require('../models/Brand');
const ProcessModel = require('../models/Process');
const ResourceAllocation = require('../models/ResourceAllocation');
const Roster = require('../models/Roster');
const { asyncHandler, requireFields } = require('../utils/helpers');
const { badRequest, notFound, conflict } = require('../utils/errors');
const { revalidateOpenRosters } = require('../services/allocation.service');
const { describeCalendar } = require('../services/calendar.service');
const audit = require('../services/audit.service');

function normalizeDays(days) {
  return [...new Set((days || []).map(Number))].filter((day) => Number.isInteger(day) && day >= 0 && day <= 6).sort();
}

async function decorate(brands) {
  const brandIds = brands.map((brand) => brand._id);
  const [processes, allocations, rosters] = await Promise.all([
    ProcessModel.find({ brand: { $in: brandIds } }).sort({ code: 1 }).lean(),
    ResourceAllocation.find({ brand: { $in: brandIds }, status: 'active' }).select('brand employee process status').lean(),
    Roster.aggregate([
      { $match: { status: { $in: ['published', 'validated', 'draft'] } } },
      { $sort: { version: -1 } },
      { $group: { _id: '$month', roster: { $first: '$_id' }, month: { $first: '$month' } } },
    ]),
  ]);
  return brands.map((brand) => {
    const brandProcesses = processes.filter((process) => String(process.brand) === String(brand._id));
    const brandAllocations = allocations.filter((allocation) => String(allocation.brand) === String(brand._id));
    const employees = new Set(brandAllocations.map((allocation) => String(allocation.employee)));
    return {
      ...brand,
      calendarLabel: describeCalendar(brand),
      processes: brandProcesses,
      processCount: brandProcesses.length,
      resourceCount: employees.size,
      allocationCount: brandAllocations.length,
      effectiveModel: brandProcesses.length === 0 ? 'unassigned' : employees.size <= 1 ? 'single' : 'multi',
    };
  });
}

const list = asyncHandler(async (req, res) => {
  const query = {};
  if (req.query.status) query.status = req.query.status;
  const brands = await Brand.find(query).sort({ name: 1 }).lean();
  res.json({ brands: await decorate(brands) });
});

const getOne = asyncHandler(async (req, res) => {
  const brand = await Brand.findById(req.params.id).lean();
  if (!brand) throw notFound('Brand not found');
  const [decorated] = await decorate([brand]);
  const allocations = await ResourceAllocation.find({ brand: brand._id, status: { $ne: 'inactive' } })
    .populate('employee', 'name empId pod designation maxDailyWorkload status')
    .populate('process', 'code name minStaffing workloadUnits')
    .populate('brand', 'name code')
    .lean();
  res.json({ brand: decorated, allocations });
});

function validateBody(body, { partial = false } = {}) {
  if (!partial) requireFields(body, ['code', 'name']);
  if (body.operatingDays !== undefined) {
    const days = normalizeDays(body.operatingDays);
    if (!days.length) throw badRequest('Select at least one operating day.');
    body.operatingDays = days;
  }
  if (body.resourceModel !== undefined && !['single', 'multi'].includes(body.resourceModel)) {
    throw badRequest('Resource model must be single or multi.');
  }
  if (body.priority !== undefined && !['standard', 'priority', 'critical'].includes(body.priority)) {
    throw badRequest('Invalid brand priority.');
  }
}

const create = asyncHandler(async (req, res) => {
  validateBody(req.body);
  const brand = await Brand.create({
    code: String(req.body.code).toUpperCase().trim(),
    name: req.body.name,
    description: req.body.description || '',
    resourceModel: req.body.resourceModel || 'single',
    operatingDays: req.body.operatingDays || [0, 1, 2, 3, 4, 5, 6],
    closedOnPublicHolidays: req.body.closedOnPublicHolidays ?? true,
    coverageNotes: req.body.coverageNotes || '',
    priority: req.body.priority || 'standard',
    status: req.body.status || 'active',
  });
  await audit.record({
    actor: req.user,
    action: 'brand.create',
    entityType: 'Brand',
    entityId: brand._id,
    entityLabel: `${brand.code} · ${brand.name}`,
    after: brand.toObject(),
    ip: req.ip,
  });
  res.status(201).json({ brand });
});

const update = asyncHandler(async (req, res) => {
  const brand = await Brand.findById(req.params.id);
  if (!brand) throw notFound('Brand not found');
  const before = brand.toObject();
  validateBody(req.body, { partial: true });

  const fields = ['name', 'description', 'resourceModel', 'operatingDays', 'closedOnPublicHolidays', 'coverageNotes', 'priority', 'status'];
  for (const field of fields) {
    if (req.body[field] !== undefined) brand[field] = req.body[field];
  }
  if (req.body.code && String(req.body.code).toUpperCase() !== brand.code) {
    brand.code = String(req.body.code).toUpperCase().trim();
  }
  if (req.body.operatingDays !== undefined) brand.operatingDays = normalizeDays(req.body.operatingDays);
  await brand.save();

  const calendarChanged =
    JSON.stringify(before.operatingDays) !== JSON.stringify(brand.operatingDays) ||
    before.closedOnPublicHolidays !== brand.closedOnPublicHolidays ||
    before.status !== brand.status;
  const revalidation = calendarChanged ? await revalidateOpenRosters(req.user) : [];

  await audit.record({
    actor: req.user,
    action: 'brand.update',
    entityType: 'Brand',
    entityId: brand._id,
    entityLabel: `${brand.code} · ${brand.name}`,
    before: { operatingDays: before.operatingDays, closedOnPublicHolidays: before.closedOnPublicHolidays, resourceModel: before.resourceModel, status: before.status, name: before.name },
    after: { operatingDays: brand.operatingDays, closedOnPublicHolidays: brand.closedOnPublicHolidays, resourceModel: brand.resourceModel, status: brand.status, name: brand.name },
    meta: { revalidation },
    ip: req.ip,
  });
  res.json({ brand, revalidation });
});

const deactivate = asyncHandler(async (req, res) => {
  const brand = await Brand.findById(req.params.id);
  if (!brand) throw notFound('Brand not found');
  const activeProcesses = await ProcessModel.countDocuments({ brand: brand._id, status: 'active' });
  brand.status = 'inactive';
  await brand.save();
  const revalidation = await revalidateOpenRosters(req.user);
  await audit.record({
    actor: req.user,
    action: 'brand.deactivate',
    entityType: 'Brand',
    entityId: brand._id,
    entityLabel: `${brand.code} · ${brand.name}`,
    before: { status: 'active', activeProcesses },
    after: { status: 'inactive' },
    meta: { note: activeProcesses ? 'Processes remain configured but are not scheduled while the brand is inactive.' : '' },
    ip: req.ip,
  });
  res.json({ brand, note: activeProcesses ? 'Brand archived. Its processes are no longer scheduled.' : 'Brand archived.' });
});

module.exports = { list, getOne, create, update, deactivate };
