const env = require('./config/env');
const { connectDatabase } = require('./config/db');
const app = require('./app');

async function start() {
  try {
    await connectDatabase();
    app.listen(env.port, () => {
      console.log(`[api] RostIfy API listening on http://localhost:${env.port} (${env.nodeEnv})`);
    });
  } catch (error) {
    console.error('[api] Failed to start:', error.message);
    process.exit(1);
  }
}

start();
