/* eslint-disable no-console */
/**
 * Production-safe demo bootstrap.
 *
 * Render's free web service has no shell, so a fresh hosted database would
 * otherwise stay empty and every demo login would fail. On startup we:
 *   1. Seed the database when it is completely empty.
 *   2. Ensure the documented demo accounts exist.
 *   3. Repair their credentials once (tracked in AuditLog), so later password
 *      changes made through Settings are never overwritten on restart.
 */
const User = require('../models/User');
const Pod = require('../models/Pod');
const Employee = require('../models/Employee');
const AuditLog = require('../models/AuditLog');
const audit = require('./audit.service');
const { seed } = require('../seed/seed');
const data = require('../seed/data');

const BOOTSTRAP_ACTION = 'system.demo_accounts_bootstrapped';

const DEMO_MANAGER = {
  name: 'Meera Raghavan',
  email: 'manager@rostify.work',
  password: 'Manager@123',
  role: 'manager',
};

const DEMO_EMPLOYEE = {
  name: 'Riya Sharma',
  email: 'riya.sharma@rostify.work',
  password: 'Employee@123',
  role: 'employee',
  empId: 'EMP-002',
};

const DEMO_LEAD_PASSWORD = 'PodLead@123';

function demoLeadDefinitions() {
  return data.pods.map((pod) => {
    const lead = data.employees.find((employee) => employee.pod === pod.code && employee.isPodLead);
    return {
      name: lead.name,
      email: `lead.${pod.name.toLowerCase()}@rostify.work`,
      password: DEMO_LEAD_PASSWORD,
      role: 'pod_lead',
      podCode: pod.code,
      empId: lead.empId,
    };
  });
}

async function resolveLinks(definition) {
  const links = { pod: null, employee: null };
  if (definition.podCode) {
    const pod = await Pod.findOne({ code: definition.podCode }).lean();
    if (!pod) return null;
    links.pod = pod._id;
  }
  if (definition.empId) {
    const employee = await Employee.findOne({ empId: definition.empId }).lean();
    if (!employee) return null;
    links.employee = employee._id;
    if (!links.pod && employee.pod) links.pod = employee.pod;
  }
  return links;
}

async function syncDemoAccount(definition, links, repair, hashes) {
  const existing = await User.findOne({ email: definition.email }).select('+passwordHash');
  if (!existing) {
    if (!hashes.has(definition.password)) {
      hashes.set(definition.password, await User.hashPassword(definition.password));
    }
    await User.create({
      name: definition.name,
      email: definition.email,
      passwordHash: hashes.get(definition.password),
      role: definition.role,
      pod: links.pod,
      employee: links.employee,
      active: true,
    });
    return { action: 'created', email: definition.email };
  }

  if (!repair) return null;

  if (!hashes.has(definition.password)) {
    hashes.set(definition.password, await User.hashPassword(definition.password));
  }
  await User.updateOne(
    { _id: existing._id },
    {
      $set: {
        name: definition.name,
        passwordHash: hashes.get(definition.password),
        role: definition.role,
        pod: links.pod,
        employee: links.employee,
        active: true,
      },
    }
  );
  return { action: 'repaired', email: definition.email };
}

async function bootstrapDemoData() {
  const [employeeCount, userCount] = await Promise.all([
    Employee.countDocuments(),
    User.countDocuments(),
  ]);
  let seeded = false;
  if (employeeCount === 0 && userCount === 0) {
    console.log('[bootstrap] Empty database detected; running demo seed...');
    await seed();
    seeded = true;
  }

  const marker = await AuditLog.exists({ action: BOOTSTRAP_ACTION });
  const repair = !marker;
  const hashes = new Map();
  const changes = [];

  const managerChange = await syncDemoAccount(
    DEMO_MANAGER,
    { pod: null, employee: null },
    repair,
    hashes
  );
  if (managerChange) changes.push(managerChange);

  for (const definition of demoLeadDefinitions()) {
    const links = await resolveLinks(definition);
    if (!links) continue;
    const change = await syncDemoAccount(definition, links, repair, hashes);
    if (change) changes.push(change);
  }

  const employeeLinks = await resolveLinks(DEMO_EMPLOYEE);
  if (employeeLinks) {
    const change = await syncDemoAccount(DEMO_EMPLOYEE, employeeLinks, repair, hashes);
    if (change) changes.push(change);
  }

  if (!marker || changes.length) {
    await audit.record({
      actorName: 'System',
      action: BOOTSTRAP_ACTION,
      entityType: 'System',
      entityLabel: 'Demo account bootstrap',
      meta: {
        seeded,
        repaired: repair,
        changes,
      },
    });
  }

  const changeSummary = changes.length
    ? `; accounts: ${changes.map((change) => `${change.action} ${change.email}`).join(', ')}`
    : '';
  console.log(`[bootstrap] Demo data ready${seeded ? ' (seeded empty database)' : ''}${changeSummary}.`);
  return { seeded, changes };
}

module.exports = { bootstrapDemoData, BOOTSTRAP_ACTION };
