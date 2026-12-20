const { asyncHandler, requireFields } = require('../utils/helpers');
const simulationService = require('../services/simulation.service');
const { revalidateOpenRosters } = require('../services/allocation.service');

const list = asyncHandler(async (req, res) => {
  const scenarios = await simulationService.listScenarios({ rosterId: req.query.rosterId || null });
  res.json({ scenarios });
});

const getOne = asyncHandler(async (req, res) => {
  const scenario = await simulationService.getScenario(req.params.id);
  res.json({ scenario });
});

const create = asyncHandler(async (req, res) => {
  requireFields(req.body, ['rosterId', 'change']);
  if (!req.body.change?.type) throw Object.assign(new Error('A change type is required.'), { status: 400 });
  const { scenario, result } = await simulationService.simulate({
    rosterId: req.body.rosterId,
    change: req.body.change,
    name: req.body.name,
    description: req.body.description,
    user: req.user,
    ip: req.ip,
  });
  res.status(201).json({ scenario: { id: scenario._id, name: scenario.name, status: scenario.status, createdAt: scenario.createdAt }, result });
});

const apply = asyncHandler(async (req, res) => {
  const result = await simulationService.applyScenario(req.params.id, { user: req.user, ip: req.ip });
  res.json(result);
});

const discard = asyncHandler(async (req, res) => {
  const scenario = await simulationService.discardScenario(req.params.id, req.user);
  res.json({ scenario });
});

module.exports = { list, getOne, create, apply, discard };
