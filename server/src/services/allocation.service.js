const ResourceAllocation = require('../models/ResourceAllocation');
const Employee = require('../models/Employee');
const ProcessModel = require('../models/Process');
const Brand = require('../models/Brand');
const Roster = require('../models/Roster');
const { badRequest, notFound, conflict } = require('../utils/errors');
const { revalidateMonthRosters } = require('./roster.service');
const audit = require('./audit.service');

async function syncEmployeeAllocations(employeeId) {
  const allocations = await ResourceAllocation.find({ employee: employeeId, status: 'active' }).lean();
  const brands = [...new Set(allocations.map((item) => String(item.brand)))];
  const processes = [...new Set(allocations.map((item) => String(item.process)))];
  await Employee.updateOne({ _id: employeeId }, { $set: { brands, processes } });
}

async function revalidateOpenRosters(actor) {
  const months = await Roster.distinct('month', { status: { $in: ['draft', 'validated', 'published'] } });
  const results = [];
  for (const month of months) {
    results.push(...(await revalidateMonthRosters(month, actor, '')));
  }
  return results;
}

async function validateAllocationInput({ employeeId, processId, brandId, workloadUnits }) {
  const employee = await Employee.findById(employeeId);
  if (!employee) throw badRequest('Employee not found');
  if (employee.status !== 'active') throw badRequest('Inactive employees cannot receive allocations.');
  const process = await ProcessModel.findById(processId);
  if (!process) throw badRequest('Process not found');
  if (process.status !== 'active') throw badRequest(`${process.code} is inactive.`);
  const brand = await Brand.findById(brandId || process.brand);
  if (!brand) throw badRequest('Brand not found');
  if (String(process.brand) !== String(brand._id)) {
    throw badRequest(`Process ${process.code} belongs to ${process.brand}, not the selected brand.`);
  }
  if (brand.status !== 'active') throw badRequest(`${brand.name} is inactive.`);
  const units = Number(workloadUnits || process.workloadUnits || 4);
  if (units > (employee.maxDailyWorkload || 8)) {
    throw badRequest(
      `${employee.name}'s daily capacity is ${employee.maxDailyWorkload} units; this allocation consumes ${units}.`
    );
  }
  return { employee, process, brand, units };
}

async function listAllocations({ employeeId, brandId, processId, podId, status = 'active' } = {}) {
  const query = {};
  if (status) query.status = status;
  if (employeeId) query.employee = employeeId;
  if (brandId) query.brand = brandId;
  if (processId) query.process = processId;

  let allocations = await ResourceAllocation.find(query)
    .populate('employee', 'name empId designation pod status maxDailyWorkload')
    .populate('brand', 'name code')
    .populate('process', 'name code workloadUnits skillsRequired')
    .sort({ createdAt: -1 })
    .lean();

  if (podId) {
    allocations = allocations.filter(
      (allocation) => String(allocation.employee?.pod) === String(podId)
    );
  }
  return allocations;
}

async function createAllocation(payload, actor) {
  const { employee, process, brand, units } = await validateAllocationInput({
    employeeId: payload.employee,
    processId: payload.process,
    brandId: payload.brand,
    workloadUnits: payload.workloadUnits,
  });

  const duplicate = await ResourceAllocation.findOne({
    employee: employee._id,
    process: process._id,
    status: 'active',
  });
  if (duplicate) throw conflict(`${employee.name} is already allocated to ${process.code}.`);

  const allocation = await ResourceAllocation.create({
    employee: employee._id,
    brand: brand._id,
    process: process._id,
    workloadUnits: units,
    effectiveFrom: payload.effectiveFrom || '2000-01-01',
    effectiveTo: payload.effectiveTo || null,
    isPrimary: Boolean(payload.isPrimary),
    note: payload.note || '',
    createdBy: actor?._id || null,
  });

  await syncEmployeeAllocations(employee._id);
  const revalidation = await revalidateOpenRosters(actor);
  await audit.record({
    actor,
    action: 'allocation.create',
    entityType: 'ResourceAllocation',
    entityId: allocation._id,
    entityLabel: `${employee.name} → ${brand.name} / ${process.code}`,
    after: { workloadUnits: units, effectiveFrom: allocation.effectiveFrom },
    meta: { revalidation },
  });
  return allocation;
}

async function updateAllocation(id, payload, actor) {
  const allocation = await ResourceAllocation.findById(id);
  if (!allocation) throw notFound('Allocation not found');
  const before = allocation.toObject();

  if (payload.employee || payload.process || payload.brand) {
    const { employee, process, brand, units } = await validateAllocationInput({
      employeeId: payload.employee || allocation.employee,
      processId: payload.process || allocation.process,
      brandId: payload.brand || allocation.brand,
      workloadUnits: payload.workloadUnits || allocation.workloadUnits,
    });
    allocation.employee = employee._id;
    allocation.process = process._id;
    allocation.brand = brand._id;
    allocation.workloadUnits = units;
  } else if (payload.workloadUnits) {
    allocation.workloadUnits = Number(payload.workloadUnits);
  }

  if (payload.effectiveFrom !== undefined) allocation.effectiveFrom = payload.effectiveFrom;
  if (payload.effectiveTo !== undefined) allocation.effectiveTo = payload.effectiveTo || null;
  if (payload.isPrimary !== undefined) allocation.isPrimary = Boolean(payload.isPrimary);
  if (payload.note !== undefined) allocation.note = payload.note;
  if (payload.status) allocation.status = payload.status;

  await allocation.save();
  await syncEmployeeAllocations(allocation.employee);
  if (before.employee && String(before.employee) !== String(allocation.employee)) {
    await syncEmployeeAllocations(before.employee);
  }
  const revalidation = await revalidateOpenRosters(actor);
  await audit.record({
    actor,
    action: 'allocation.update',
    entityType: 'ResourceAllocation',
    entityId: allocation._id,
    entityLabel: allocation._id.toString(),
    before: { workloadUnits: before.workloadUnits, status: before.status, effectiveTo: before.effectiveTo },
    after: { workloadUnits: allocation.workloadUnits, status: allocation.status, effectiveTo: allocation.effectiveTo },
    meta: { revalidation },
  });
  return allocation;
}

async function deleteAllocation(id, actor) {
  const allocation = await ResourceAllocation.findById(id).populate('employee', 'name').populate('process', 'code');
  if (!allocation) throw notFound('Allocation not found');
  const snapshot = {
    employee: allocation.employee?._id,
    brand: allocation.brand,
    process: allocation.process,
    workloadUnits: allocation.workloadUnits,
  };
  await ResourceAllocation.deleteOne({ _id: allocation._id });
  if (snapshot.employee) await syncEmployeeAllocations(snapshot.employee);
  const revalidation = await revalidateOpenRosters(actor);
  await audit.record({
    actor,
    action: 'allocation.remove',
    entityType: 'ResourceAllocation',
    entityId: allocation._id,
    entityLabel: `${allocation.employee?.name || 'Employee'} / ${allocation.process?.code || 'Process'}`,
    before: snapshot,
    meta: { revalidation },
  });
  return { removed: true };
}

module.exports = {
  listAllocations,
  createAllocation,
  updateAllocation,
  deleteAllocation,
  syncEmployeeAllocations,
  revalidateOpenRosters,
};
