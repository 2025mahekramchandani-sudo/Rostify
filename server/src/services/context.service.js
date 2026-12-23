const OperatingRule = require('../models/OperatingRule');
const Brand = require('../models/Brand');
const ProcessModel = require('../models/Process');
const Employee = require('../models/Employee');
const Pod = require('../models/Pod');
const ResourceAllocation = require('../models/ResourceAllocation');
const LeaveRequest = require('../models/LeaveRequest');
const EmployeeAvailability = require('../models/EmployeeAvailability');
const PublicHoliday = require('../models/PublicHoliday');
const { monthRange } = require('../utils/dates');

/**
 * Loads every input the scheduling / validation / coverage engines need.
 */
async function loadContext(month) {
  const { start, end, dates } = monthRange(month);

  const [rules, brands, processes, employees, pods, allocations, leaves, availability, holidays] =
    await Promise.all([
      OperatingRule.get(),
      Brand.find({}).lean(),
      ProcessModel.find({}).lean(),
      Employee.find({}).lean(),
      Pod.find({}).lean(),
      ResourceAllocation.find({
        status: 'active',
        effectiveFrom: { $lte: end },
        $or: [{ effectiveTo: null }, { effectiveTo: { $gte: start } }],
      }).lean(),
      LeaveRequest.find({
        status: 'approved',
        startDate: { $lte: end },
        endDate: { $gte: start },
      }).lean(),
      EmployeeAvailability.find({ date: { $gte: start, $lte: end } }).lean(),
      PublicHoliday.find({ date: { $gte: start, $lte: end } }).lean(),
    ]);

  const brandById = new Map(brands.map((b) => [String(b._id), b]));
  const processById = new Map(processes.map((p) => [String(p._id), p]));
  const employeeById = new Map(employees.map((e) => [String(e._id), e]));
  const podById = new Map(pods.map((p) => [String(p._id), p]));

  const allocationsByProcess = new Map();
  const allocationsByEmployee = new Map();
  for (const allocation of allocations) {
    const processKey = String(allocation.process);
    if (!allocationsByProcess.has(processKey)) allocationsByProcess.set(processKey, []);
    allocationsByProcess.get(processKey).push(allocation);
    const employeeKey = String(allocation.employee);
    if (!allocationsByEmployee.has(employeeKey)) allocationsByEmployee.set(employeeKey, []);
    allocationsByEmployee.get(employeeKey).push(allocation);
  }

  const leaveByEmployee = new Map();
  for (const leave of leaves) {
    const key = String(leave.employee);
    if (!leaveByEmployee.has(key)) leaveByEmployee.set(key, []);
    leaveByEmployee.get(key).push(leave);
  }

  const availabilityByKey = new Map();
  for (const row of availability) {
    availabilityByKey.set(`${row.employee}|${row.date}`, row);
  }

  return {
    month,
    start,
    end,
    dates,
    rules,
    brands,
    processes,
    employees,
    pods,
    allocations,
    leaves,
    availability,
    holidays,
    brandById,
    processById,
    employeeById,
    podById,
    allocationsByProcess,
    allocationsByEmployee,
    leaveByEmployee,
    availabilityByKey,
  };
}

/** Allocation valid for a given date. */
function allocationOn(ctx, employeeId, processId, date) {
  const list = ctx.allocationsByEmployee.get(String(employeeId)) || [];
  return (
    list.find((allocation) => {
      if (String(allocation.process) !== String(processId)) return false;
      if (allocation.status !== 'active') return false;
      if (allocation.effectiveFrom && allocation.effectiveFrom > date) return false;
      if (allocation.effectiveTo && allocation.effectiveTo < date) return false;
      return true;
    }) || null
  );
}

function isOnLeave(ctx, employeeId, date) {
  const leaves = ctx.leaveByEmployee.get(String(employeeId)) || [];
  return leaves.find((leave) => leave.status === 'approved' && leave.startDate <= date && leave.endDate >= date) || null;
}

function availabilityOverride(ctx, employeeId, date) {
  return ctx.availabilityByKey.get(`${employeeId}|${date}`) || null;
}

/** Employee-level hard availability (leave, explicit unavailability). Weekly offs are planned separately. */
function isEmployeeAvailable(ctx, employeeId, date) {
  const employee = ctx.employeeById.get(String(employeeId));
  if (!employee || employee.status !== 'active') return false;
  if (isOnLeave(ctx, employeeId, date)) return false;
  const override = availabilityOverride(ctx, employeeId, date);
  if (override && override.available === false) return false;
  return true;
}

module.exports = { loadContext, allocationOn, isOnLeave, availabilityOverride, isEmployeeAvailable };
