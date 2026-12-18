'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sortWaiting, blockingMembers, CONFIRMATION_LIMIT } = require('../src/domain/registration');

test('waiting priority: division A then C then B, requestSeq breaks same-minute ties', () => {
  const entries = [
    { division: 'B', requestSeq: 1 }, { division: 'A', requestSeq: 9 },
    { division: 'C', requestSeq: 2 }, { division: 'A', requestSeq: 3 },
    { division: 'C', requestSeq: 4 }, { division: 'B', requestSeq: 5 },
  ];
  assert.deepEqual(sortWaiting(entries).map((e) => e.requestSeq), [3, 9, 2, 4, 1, 5]);
});
test('blocked members are those at the 4-confirmation limit', () => {
  const entry = { rosterSnapshot: [{ user: 'u1', name: 'One' }, { user: 'u2', name: 'Two' }] };
  const counts = new Map([['u1', CONFIRMATION_LIMIT], ['u2', 3]]);
  assert.deepEqual(blockingMembers(entry, counts).map((m) => m.name), ['One']);
});
