'use strict';

// Netlify serverless entry point: same Express app as backend/src/server.js,
// with database connection (and first-run seed) initialized once per instance.
const serverless = require('../../backend/node_modules/serverless-http');
const { assertServerConfig } = require('../../backend/src/config');
const { connectDb } = require('../../backend/src/db');
const { seedIfEmpty } = require('../../backend/src/seed');
const app = require('../../backend/src/app');

let initPromise = null;
function init() {
  if (!initPromise) {
    initPromise = (async () => {
      assertServerConfig();
      await connectDb();
      if (process.env.SEED_ON_START === 'true') await seedIfEmpty();
    })().catch((err) => { initPromise = null; throw err; });
  }
  return initPromise;
}

const handler = serverless(app, { basePath: '/.netlify/functions' });
exports.handler = async (event, context) => {
  context.callbackWaitsForEmptyEventLoop = false;
  await init();
  return handler(event, context);
};
