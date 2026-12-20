const { asyncHandler } = require('../utils/helpers');
const { getDashboard } = require('../services/dashboard.service');
const { format } = require('../utils/dates');

const overview = asyncHandler(async (req, res) => {
  const today = format(new Date());
  const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : today.slice(0, 7);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : today;
  const data = await getDashboard({ month, date, user: req.user });
  res.json(data);
});

module.exports = { overview };
