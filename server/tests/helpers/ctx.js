const { monthDates } = require('../../src/utils/dates');

let counter = 0xff00;
function oid() {
  counter += 1;
  return counter.toString(16).padStart(24, '0');
}

const DEFAULT_RULES = {
  defaultMaxDailyWorkload: 8,
  workdayUnits: 4,
  minWeeklyOffs: 1,
  maxConsecutiveWorkingDays: 6,
  blockPublishOnCritical: true,
  requireSkillMatch: true,
  allowMultipleProcessesPerDay: true,
  fairnessTolerancePct: 25,
};

/**
 * Builds an in-memory scheduling context identical in shape to loadContext(),
 * so the engine can be unit-tested without a database.
 */
function buildCtx({
  month = '2027-03',
  dates,
  rules = {},
  brands = [],
  processes = [],
  employees = [],
  allocations = [],
  leaves = [],
  availability = [],
  holidays = [],
} = {}) {
  const allDates = dates || monthDates(month);

  const brandDocs = brands.map((brand, index) => ({
    _id: brand._id || oid(),
    code: brand.code || `B${index + 1}`,
    name: brand.name || `Brand ${index + 1}`,
    status: brand.status || 'active',
    operatingDays: brand.operatingDays || [0, 1, 2, 3, 4, 5, 6],
    closedOnPublicHolidays: brand.closedOnPublicHolidays ?? false,
    ...brand,
  }));
  const brandByKey = new Map(brands.map((brand, index) => [brand.key, brandDocs[index]]));

  const processDocs = processes.map((process, index) => {
    const brandDoc = brandByKey.get(process.brand);
    return {
      _id: process._id || oid(),
      code: process.code || `P${index + 1}`,
      name: process.name || `Process ${index + 1}`,
      brand: brandDoc ? brandDoc._id : process.brand,
      status: process.status || 'active',
      operatingDays: process.operatingDays || [0, 1, 2, 3, 4, 5, 6],
      closedOnPublicHolidays: process.closedOnPublicHolidays ?? false,
      minStaffing: process.minStaffing ?? 1,
      minStaffingByDay: process.minStaffingByDay || {},
      skillsRequired: process.skillsRequired || [],
      workloadUnits: process.workloadUnits ?? 4,
      shiftStart: process.shiftStart || '',
      shiftEnd: process.shiftEnd || '',
      ...process,
      brand: brandDoc ? brandDoc._id : process.brand,
    };
  });
  const processByKey = new Map(processes.map((process, index) => [process.key, processDocs[index]]));

  const employeeDocs = employees.map((employee, index) => ({
    _id: employee._id || oid(),
    empId: employee.empId || `E${String(index + 1).padStart(2, '0')}`,
    name: employee.name || `Employee ${index + 1}`,
    status: employee.status || 'active',
    weeklyOffDays: employee.weeklyOffDays || [0],
    maxDailyWorkload: employee.maxDailyWorkload ?? 8,
    skills: employee.skills || [],
    preferences: employee.preferences || { preferredProcesses: [] },
    ...employee,
  }));
  const employeeByKey = new Map(employees.map((employee, index) => [employee.key, employeeDocs[index]]));

  const allocationDocs = allocations.map((allocation) => {
    const employee = employeeByKey.get(allocation.employee);
    const process = processByKey.get(allocation.process);
    const brandKey = allocation.brand || processes.find((item) => item.key === allocation.process)?.brand;
    const brand = brandByKey.get(brandKey);
    return {
      _id: oid(),
      employee: employee._id,
      process: process._id,
      brand: brand ? brand._id : null,
      workloadUnits: allocation.workloadUnits ?? null,
      effectiveFrom: allocation.effectiveFrom || '2000-01-01',
      effectiveTo: allocation.effectiveTo || null,
      status: 'active',
    };
  });

  const leaveDocs = leaves.map((leave, index) => ({
    _id: `leave-${index}`,
    employee: employeeByKey.get(leave.employee)._id,
    startDate: leave.startDate,
    endDate: leave.endDate,
    status: 'approved',
    leaveType: leave.leaveType || 'Casual Leave',
  }));

  const availabilityDocs = availability.map((row, index) => ({
    _id: `avail-${index}`,
    employee: employeeByKey.get(row.employee)._id,
    date: row.date,
    available: row.available ?? false,
    type: row.type || 'unavailable',
    reason: row.reason || 'Unavailable',
  }));

  const brandById = new Map(brandDocs.map((brand) => [String(brand._id), brand]));
  const processById = new Map(processDocs.map((process) => [String(process._id), process]));
  const employeeById = new Map(employeeDocs.map((employee) => [String(employee._id), employee]));
  const allocationsByProcess = new Map();
  const allocationsByEmployee = new Map();
  for (const allocation of allocationDocs) {
    const processKey = String(allocation.process);
    if (!allocationsByProcess.has(processKey)) allocationsByProcess.set(processKey, []);
    allocationsByProcess.get(processKey).push(allocation);
    const employeeKey = String(allocation.employee);
    if (!allocationsByEmployee.has(employeeKey)) allocationsByEmployee.set(employeeKey, []);
    allocationsByEmployee.get(employeeKey).push(allocation);
  }
  const leaveByEmployee = new Map();
  for (const leave of leaveDocs) {
    const key = String(leave.employee);
    if (!leaveByEmployee.has(key)) leaveByEmployee.set(key, []);
    leaveByEmployee.get(key).push(leave);
  }
  const availabilityByKey = new Map(availabilityDocs.map((row) => [`${row.employee}|${row.date}`, row]));

  return {
    month,
    start: allDates[0],
    end: allDates[allDates.length - 1],
    dates: allDates,
    rules: { ...DEFAULT_RULES, ...rules },
    brands: brandDocs,
    processes: processDocs,
    employees: employeeDocs,
    pods: [],
    allocations: allocationDocs,
    leaves: leaveDocs,
    availability: availabilityDocs,
    holidays,
    brandById,
    processById,
    employeeById,
    podById: new Map(),
    allocationsByProcess,
    allocationsByEmployee,
    leaveByEmployee,
    availabilityByKey,
    _keys: { brandByKey, processByKey, employeeByKey },
  };
}

/** Finds working entries for an employee (by fixture key) and date. */
function workingFor(ctx, result, employeeKey, date) {
  const employee = ctx._keys.employeeByKey.get(employeeKey);
  return result.entries.filter(
    (entry) => String(entry.employee) === String(employee._id) && entry.date === date && entry.status === 'working'
  );
}

function processOf(ctx, key) {
  return ctx._keys.processByKey.get(key);
}

module.exports = { buildCtx, oid, workingFor, processOf };
