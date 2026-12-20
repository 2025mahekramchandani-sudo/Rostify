const { asyncHandler } = require('../utils/helpers');
const { getMyRoster } = require('../services/myRoster.service');

const roster = asyncHandler(async (req, res) => {
  const result = await getMyRoster(req.user, req.query.month);
  res.json(result);
});

module.exports = { roster };
