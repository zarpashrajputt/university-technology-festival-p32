'use strict';
const CONFIRMATION_LIMIT = 4;
const DIVISION_RANK = { A: 0, C: 1, B: 2 };
function compareWaiting(a, b) {
  return (DIVISION_RANK[a.division] - DIVISION_RANK[b.division]) || (a.requestSeq - b.requestSeq);
}
function sortWaiting(entries) { return [...entries].sort(compareWaiting); }
function blockingMembers(entry, counts) {
  return entry.rosterSnapshot.filter((m) => (counts.get(String(m.user)) || 0) >= CONFIRMATION_LIMIT);
}
function isEligible(entry, counts) { return blockingMembers(entry, counts).length === 0; }
module.exports = { CONFIRMATION_LIMIT, DIVISION_RANK, compareWaiting, sortWaiting, blockingMembers, isEligible };
