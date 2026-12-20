const { asyncHandler, requireFields } = require('../utils/helpers');
const { scopedPod } = require('../utils/scope');
const allocationService = require('../services/allocation.service');

const list = asyncHandler(async (req, res) => {
  const podId = scopedPod(req.user, req.query.pod);
  const allocations = await allocationService.listAllocations({
    employeeId: req.query.employee || undefined,
    brandId: req.query.brand || undefined,
    processId: req.query.process || undefined,
    podId: podId || undefined,
    status: req.query.status === 'all' ? undefined : req.query.status || 'active',
  });
  res.json({ allocations });
});

const create = asyncHandler(async (req, res) => {
  requireFields(req.body, ['employee', 'process']);
  const allocation = await allocationService.createAllocation(req.body, req.user);
  res.status(201).json({ allocation });
});

const update = asyncHandler(async (req, res) => {
  const allocation = await allocationService.updateAllocation(req.params.id, req.body, req.user);
  res.json({ allocation });
});

const remove = asyncHandler(async (req, res) => {
  const result = await allocationService.deleteAllocation(req.params.id, req.user);
  res.json(result);
});

module.exports = { list, create, update, remove };
