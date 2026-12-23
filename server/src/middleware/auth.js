const jwt = require('jsonwebtoken');
const User = require('../models/User');
const env = require('../config/env');
const { forbidden } = require('../utils/errors');

function signToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

function extractToken(req) {
  if (req.cookies?.[env.cookieName]) return req.cookies[env.cookieName];
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  return null;
}

async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) return res.status(401).json({ error: 'Authentication required' });
    const payload = jwt.verify(token, env.jwtSecret);
    const user = await User.findById(payload.sub).select('-passwordHash');
    if (!user || !user.active) return res.status(401).json({ error: 'Account is inactive or missing' });
    req.user = user;
    return next();
  } catch (error) {
    return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

/** Attach req.user when a valid session exists, but never reject the request. */
async function optionalAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (token) {
      const payload = jwt.verify(token, env.jwtSecret);
      const user = await User.findById(payload.sub).select('-passwordHash');
      if (user && user.active) req.user = user;
    }
  } catch {
    /* missing, expired or invalid session -> treat as anonymous */
  }
  return next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (!roles.includes(req.user.role)) return next(forbidden('Your role does not permit this action.'));
    return next();
  };
}

/** Pod leads may only read/write records belonging to their pod. */
function canAccessEmployee(user, employee) {
  if (!user) return false;
  if (user.role === 'manager') return true;
  if (user.role !== 'pod_lead') return false;
  const podId = employee?.pod?._id || employee?.pod;
  return Boolean(podId && user.pod && String(podId) === String(user.pod));
}

function requireStaff(req, res, next) {
  if (!['manager', 'pod_lead'].includes(req.user?.role)) {
    return next(forbidden('This area is not available for employee accounts.'));
  }
  return next();
}

function requireManager(req, res, next) {
  if (req.user?.role !== 'manager') return next(forbidden('Manager role required.'));
  return next();
}

module.exports = { signToken, requireAuth, optionalAuth, requireRole, requireManager, requireStaff, canAccessEmployee, extractToken };
