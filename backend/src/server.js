'use strict';

const { config, assertServerConfig } = require('./config');
const { connectDb } = require('./db');
const app = require('./app');

async function start() {
  assertServerConfig();
  await connectDb();
  app.listen(config.port, () => {
    console.log(`University Technology Festival (P32) API listening on port ${config.port}`);
  });
}

start().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
