'use strict';

const { config, assertServerConfig } = require('./config');
const { connectDb } = require('./db');
const app = require('./app');
const { seedIfEmpty } = require('./seed');

async function start() {
  assertServerConfig();
  await connectDb();
  if (process.env.SEED_ON_START === 'true') await seedIfEmpty();
  app.listen(config.port, () => {
    console.log(`University Technology Festival (P32) API listening on port ${config.port}`);
  });
}

start().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
