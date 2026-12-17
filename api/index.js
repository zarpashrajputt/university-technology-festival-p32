'use strict';

// Vercel serverless entry point: the same Express app that backend/src/server.js
// serves on Render/Railway, with the database connection (and first-run seed)
// initialized once per warm instance.
const { assertServerConfig } = require('../backend/src/config');
const { connectDb } = require('../backend/src/db');
const { seedIfEmpty } = require('../backend/src/seed');
const app = require('../backend/src/app');

let initPromise = null;

function init() {
  if (!initPromise) {
    initPromise = (async () => {
      assertServerConfig();
      await connectDb();
      if (process.env.SEED_ON_START === 'true') await seedIfEmpty();
    })().catch((err) => {
      initPromise = null; // allow the next request to retry
      throw err;
    });
  }
  return initPromise;
}

module.exports = async (req, res) => {
  try {
    await init();
  } catch (err) {
    console.error(err.message);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Server initialization failed. Check environment variables and database connection.' }));
    return;
  }
  return app(req, res);
};
