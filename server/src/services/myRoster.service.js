const Roster = require('../models/Roster');
const RosterEntry = require('../models/RosterEntry');
const Employee = require('../models/Employee');
const { badRequest, notFound } = require('../utils/errors');

const ROSTER_FIELDS = 'month version status generatedAt validatedAt publishedAt';

/**
 * Read-only, self-scoped schedule for an employee account.
 * Employees never receive organisation-wide figures or another person's rows.
 */
async function getMyRoster(user, month) {
  if (!/^\d{4}-\d{2}$/.test(month || '')) throw badRequest('A valid month (YYYY-MM) is required.');
  if (!user.employee) throw notFound('No employee profile is linked to this account.');

  const employee = await Employee.findById(user.employee)
    .select('empId name email designation pod status')
    .populate('pod', 'name code')
    .lean();
  if (!employee) throw notFound('Employee profile not found.');

  const roster = await Roster.findOne({ month }).sort({ version: -1 }).select(ROSTER_FIELDS).lean();

  let entries = [];
  if (roster) {
    entries = await RosterEntry.find({ roster: roster._id, employee: employee._id })
      .populate('brand', 'code name')
      .populate('process', 'code name')
      .sort({ date: 1 })
      .lean();
  }

  const state = !roster ? 'not_generated' : entries.length ? 'ready' : 'not_assigned';

  return {
    month,
    employee: {
      id: employee._id,
      empId: employee.empId,
      name: employee.name,
      designation: employee.designation,
      podName: employee.pod?.name || null,
    },
    roster: roster
      ? {
          id: roster._id,
          month: roster.month,
          version: roster.version,
          status: roster.status,
          generatedAt: roster.generatedAt,
          validatedAt: roster.validatedAt,
          publishedAt: roster.publishedAt,
        }
      : null,
    state,
    entries: entries.map((entry) => ({
      id: entry._id,
      date: entry.date,
      status: entry.status,
      brand: entry.brand ? { code: entry.brand.code, name: entry.brand.name } : null,
      process: entry.process ? { code: entry.process.code, name: entry.process.name } : null,
      workloadUnits: entry.workloadUnits || 0,
      note: entry.note || '',
    })),
  };
}

module.exports = { getMyRoster };
