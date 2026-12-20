const PublicHoliday = require('../models/PublicHoliday');
const { asyncHandler, requireFields } = require('../utils/helpers');
const { badRequest, notFound } = require('../utils/errors');
const { format, isDateStr, monthOf } = require('../utils/dates');
const { revalidateMonthRosters } = require('../services/roster.service');
const Roster = require('../models/Roster');
const audit = require('../services/audit.service');

async function revalidateFor(date, actor) {
  const month = monthOf(date);
  const exists = await Roster.exists({ month, status: { $in: ['draft', 'validated', 'published'] } });
  if (!exists) return [];
  return revalidateMonthRosters(month, actor, '');
}

const list = asyncHandler(async (req, res) => {
  const month = req.query.month && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : format(new Date()).slice(0, 7);
  const query = { date: { $gte: `${month}-01`, $lte: `${month}-31` } };
  const holidays = await PublicHoliday.find(query)
    .populate('brand', 'name code')
    .populate('process', 'code name')
    .sort({ date: 1 })
    .lean();
  res.json({ month, holidays });
});

const create = asyncHandler(async (req, res) => {
  requireFields(req.body, ['date', 'name']);
  if (!isDateStr(req.body.date)) throw badRequest('Date must be YYYY-MM-DD.');
  const scope = req.body.scope || 'global';
  if (!['global', 'brand', 'process'].includes(scope)) throw badRequest('Invalid holiday scope.');
  if (scope === 'brand' && !req.body.brand) throw badRequest('Select a brand for a brand holiday.');
  if (scope === 'process' && !req.body.process) throw badRequest('Select a process for a process holiday.');
  const holiday = await PublicHoliday.create({
    date: req.body.date,
    name: req.body.name,
    scope,
    brand: scope === 'brand' ? req.body.brand : null,
    process: scope === 'process' ? req.body.process : null,
    note: req.body.note || '',
  });
  const revalidation = await revalidateFor(holiday.date, req.user);
  await audit.record({
    actor: req.user,
    action: 'holiday.create',
    entityType: 'PublicHoliday',
    entityId: holiday._id,
    entityLabel: `${holiday.name} · ${holiday.date}`,
    after: holiday.toObject(),
    meta: { revalidation },
    ip: req.ip,
  });
  res.status(201).json({ holiday, revalidation });
});

const remove = asyncHandler(async (req, res) => {
  const holiday = await PublicHoliday.findById(req.params.id);
  if (!holiday) throw notFound('Holiday not found');
  const snapshot = holiday.toObject();
  await PublicHoliday.deleteOne({ _id: holiday._id });
  const revalidation = await revalidateFor(snapshot.date, req.user);
  await audit.record({
    actor: req.user,
    action: 'holiday.remove',
    entityType: 'PublicHoliday',
    entityId: holiday._id,
    entityLabel: `${snapshot.name} · ${snapshot.date}`,
    before: snapshot,
    meta: { revalidation },
    ip: req.ip,
  });
  res.json({ removed: true, revalidation });
});

module.exports = { list, create, remove };
