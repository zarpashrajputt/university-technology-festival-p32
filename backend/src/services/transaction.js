'use strict';

const mongoose = require('mongoose');
const Festival = require('../models/Festival');

/**
 * Run `work(session)` in a MongoDB transaction (Atlas / replica set).
 *
 * After the work, the singleton festival document is incremented inside the
 * same transaction. That common write is deliberate: two concurrent
 * constraint-critical transactions (e.g. two publishes) then write the same
 * document, so one conflicts and `withTransaction` retries it against the
 * other's committed state instead of both committing a violation.
 *
 * On a standalone mongod (local development without a replica set)
 * transactions are unavailable; the work is re-run without a session.
 * Callers also hold the shared mutation mutex, so check-then-write remains
 * atomic within this process in that fallback. Production (Atlas) always
 * takes the transactional path.
 */
async function runInTransaction(work) {
  let session;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
      await Festival.updateOne({ key: 'main' }, { $inc: { constraintVersion: 1 } }, { session });
    });
    return result;
  } catch (err) {
    if (isTransactionUnsupported(err)) {
      return work(null);
    }
    throw err;
  } finally {
    if (session) await session.endSession().catch(() => {});
  }
}

function isTransactionUnsupported(err) {
  const message = String((err && err.message) || '');
  return (
    /Transaction numbers are only allowed on a replica set member or mongos/i.test(message) ||
    /transactions are not supported/i.test(message) ||
    /Transaction.*not supported/i.test(message)
  );
}

module.exports = { runInTransaction, isTransactionUnsupported };
