const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function required(name, fallback) {
  const value = process.env[name] || fallback;
  if (!value) {
    // Fail fast on missing critical config, but allow tests to inject their own values.
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/roster_intelligence',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-insecure-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  cookieName: process.env.COOKIE_NAME || 'rostar_session',
  seed: {
    managerEmail: process.env.SEED_MANAGER_EMAIL || 'manager@pvn.demo',
    managerPassword: process.env.SEED_MANAGER_PASSWORD || 'Manager@123',
    leadPassword: process.env.SEED_LEAD_PASSWORD || 'PodLead@123',
    force: process.env.SEED_FORCE === 'true',
  },
  isProd: (process.env.NODE_ENV || 'development') === 'production',
};

env.required = required;

module.exports = env;
