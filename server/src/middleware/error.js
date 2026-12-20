const env = require('../config/env');

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err.name === 'ValidationError') {
    return res.status(400).json({
      error: 'Validation failed',
      details: Object.fromEntries(
        Object.entries(err.errors || {}).map(([key, value]) => [key, value.message])
      ),
    });
  }
  if (err.name === 'CastError') {
    return res.status(400).json({ error: `Invalid ${err.path || 'identifier'}` });
  }
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    return res.status(409).json({ error: `A record with that ${field} already exists.` });
  }

  const status = err.status || 500;
  if (status >= 500) {
    console.error('[api]', err);
  }
  return res.status(status).json({
    error: err.message || 'Unexpected server error',
    ...(err.details ? { details: err.details } : {}),
    ...(env.nodeEnv === 'development' && status >= 500 ? { stack: err.stack } : {}),
  });
}

function notFoundHandler(req, res) {
  res.status(404).json({ error: `Unknown endpoint: ${req.method} ${req.originalUrl}` });
}

module.exports = { errorHandler, notFoundHandler };
