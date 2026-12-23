const User = require('../models/User');
const Pod = require('../models/Pod');
const env = require('../config/env');
const { signToken } = require('../middleware/auth');
const { asyncHandler, requireFields } = require('../utils/helpers');
const { badRequest } = require('../utils/errors');
const audit = require('../services/audit.service');

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: env.isProd,
  maxAge: 12 * 60 * 60 * 1000,
  path: '/',
});

const login = asyncHandler(async (req, res) => {
  requireFields(req.body, ['email', 'password']);
  const email = String(req.body.email).toLowerCase().trim();
  const user = await User.findOne({ email }).select('+passwordHash');
  const valid = user && user.active ? await user.verifyPassword(String(req.body.password)) : false;
  if (!valid) {
    await audit.record({
      action: 'auth.login_failed',
      entityType: 'User',
      actorName: email,
      meta: { ip: req.ip },
      ip: req.ip,
    });
    throw badRequest('Invalid email or password.');
  }

  user.lastLoginAt = new Date();
  await user.save();
  const token = signToken(user);
  res.cookie(env.cookieName, token, cookieOptions());

  const pod = user.pod ? await Pod.findById(user.pod).lean() : null;
  await audit.record({ actor: user, action: 'auth.login', entityType: 'User', entityId: user._id, entityLabel: user.email, ip: req.ip });

  res.json({ token, user: { ...user.toSafeJSON(), podName: pod?.name || null } });
});

const logout = asyncHandler(async (req, res) => {
  res.clearCookie(env.cookieName, { ...cookieOptions(), maxAge: undefined });
  res.json({ ok: true });
});

const sessionUser = async (user) => {
  const pod = user.pod ? await Pod.findById(user.pod).lean() : null;
  return { ...user.toSafeJSON(), podName: pod?.name || null };
};

const me = asyncHandler(async (req, res) => {
  res.json({ user: await sessionUser(req.user) });
});

/**
 * Public session probe used by the SPA on load. It always answers 200 so an
 * anonymous visitor is a normal response rather than a console 401 error.
 */
const session = asyncHandler(async (req, res) => {
  if (!req.user) return res.json({ authenticated: false, user: null });
  return res.json({ authenticated: true, user: await sessionUser(req.user) });
});

module.exports = { login, logout, me, session };
