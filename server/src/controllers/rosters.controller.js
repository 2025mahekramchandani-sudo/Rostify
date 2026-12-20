const Roster = require('../models/Roster');
const Employee = require('../models/Employee');
const { asyncHandler, requireFields } = require('../utils/helpers');
const { badRequest, notFound, forbidden } = require('../utils/errors');
const { scopedPod } = require('../utils/scope');
const rosterService = require('../services/roster.service');

const list = asyncHandler(async (req, res) => {
  const rosters = await rosterService.listRosters({ month: req.query.month || null, status: req.query.status || null });
  res.json({ rosters });
});

const detail = asyncHandler(async (req, res) => {
  const podId = scopedPod(req.user, req.query.pod);
  const data = await rosterService.getRosterDetail(req.params.id, { podId });
  if (podId) {
    // Pod leads only see suggestions they or their pod raised.
    const employees = await Employee.find({ pod: podId }).select('_id').lean();
    const ids = new Set(employees.map((employee) => String(employee._id)));
    data.suggestions = data.suggestions.filter(
      (item) => String(item.createdBy) === String(req.user._id) || ids.has(String(item.employee?._id || item.employee))
    );
  }
  res.json(data);
});

const latest = asyncHandler(async (req, res) => {
  const { month } = req.query;
  if (!/^\d{4}-\d{2}$/.test(month || '')) throw badRequest('A month (YYYY-MM) is required.');
  const roster =
    (await Roster.findOne({ month, status: 'published' }).sort({ version: -1 }).lean()) ||
    (await Roster.findOne({ month }).sort({ version: -1 }).lean());
  if (!roster) return res.json({ roster: null, entries: [], conflicts: [], suggestions: [] });
  const podId = scopedPod(req.user, req.query.pod);
  const data = await rosterService.getRosterDetail(roster._id, { podId });
  res.json(data);
});

const generate = asyncHandler(async (req, res) => {
  requireFields(req.body, ['month']);
  const result = await rosterService.generateRoster({ month: req.body.month, user: req.user, ip: req.ip });
  res.status(201).json({
    roster: result.roster,
    unsatisfied: result.unsatisfied,
    engineNotes: result.engineNotes,
    coverage: result.coverage,
  });
});

const validateRoster = asyncHandler(async (req, res) => {
  const result = await rosterService.revalidateRoster(req.params.id, req.user, req.ip);
  res.json({
    roster: result.roster,
    conflicts: result.conflicts,
    coverage: result.coverage.summary,
    sync: result.sync,
  });
});

const publish = asyncHandler(async (req, res) => {
  const result = await rosterService.publishRoster(req.params.id, req.user, req.ip);
  res.json({ roster: result.roster, alreadyPublished: result.alreadyPublished });
});

const upsertEntry = asyncHandler(async (req, res) => {
  const result = await rosterService.upsertEntry(req.params.id, req.body, req.user, req.ip);
  res.json(result);
});

const deleteEntry = asyncHandler(async (req, res) => {
  const result = await rosterService.deleteEntry(req.params.id, req.params.entryId, req.user, req.ip);
  res.json(result);
});

const createSuggestion = asyncHandler(async (req, res) => {
  const { id: rosterId } = req.params;
  const roster = await Roster.findById(rosterId).lean();
  if (!roster) throw notFound('Roster not found');
  if (req.body.employee) {
    const employee = await Employee.findById(req.body.employee).lean();
    if (!employee) throw badRequest('Employee not found');
    if (req.user.role === 'pod_lead' && String(employee.pod) !== String(req.user.pod)) {
      throw forbidden('Pod leads can only raise changes for their own pod.');
    }
  }
  if (req.body.date && !String(req.body.date).startsWith(roster.month)) {
    throw badRequest(`Date must fall inside ${roster.month}.`);
  }
  const suggestion = await rosterService.createSuggestion({ rosterId, ...req.body }, req.user);
  res.status(201).json({ suggestion });
});

const reviewSuggestion = asyncHandler(async (req, res) => {
  const suggestion = await rosterService.reviewSuggestion(req.params.id, req.body, req.user);
  res.json({ suggestion });
});

module.exports = {
  list,
  latest,
  detail,
  generate,
  validateRoster,
  publish,
  upsertEntry,
  deleteEntry,
  createSuggestion,
  reviewSuggestion,
};
