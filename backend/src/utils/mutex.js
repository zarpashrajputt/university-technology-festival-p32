'use strict';

/**
 * A tiny in-process async mutex. All festival/event mutations run through
 * one shared instance so a check-then-write sequence (notably the same-fee
 * competition constraint) cannot interleave with another mutation in this
 * process. Cross-process safety comes from the MongoDB transaction in
 * eventService, which also writes a common festival document so concurrent
 * transactions conflict and retry instead of both committing.
 */
class Mutex {
  constructor() {
    this.tail = Promise.resolve();
  }

  runExclusive(fn) {
    const result = this.tail.then(() => fn());
    // Keep the chain alive even when fn rejects.
    this.tail = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }
}

// Shared by festival configuration, clock advances and event mutations.
const mutationMutex = new Mutex();

module.exports = { Mutex, mutationMutex };
