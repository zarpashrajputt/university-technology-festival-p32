'use strict';

const { computeState } = require('./eventState');

/** Plain text comparison of codes (not numeric, not locale-aware). */
function compareCode(a, b) {
  if (a.code < b.code) return -1;
  if (a.code > b.code) return 1;
  return 0;
}

const STATE_ORDER = { Open: 0, Closed: 1, Upcoming: 2 };
const SORT_OPTIONS = ['default', 'fee-asc', 'fee-desc', 'closing-asc', 'closing-desc'];

/**
 * Catalog ordering.
 * - default: state order Open, Closed, Upcoming; within a state closing
 *   ascending, then code ascending (text).
 * - explicit fee/closing sort replaces state grouping; ties by code ascending.
 */
function sortEvents(events, clock, sort = 'default') {
  const list = [...events];
  const byClosingThenCode = (a, b) =>
    a.closingAt.getTime() - b.closingAt.getTime() || compareCode(a, b);

  switch (sort) {
    case 'fee-asc':
      return list.sort((a, b) => a.fee - b.fee || compareCode(a, b));
    case 'fee-desc':
      return list.sort((a, b) => b.fee - a.fee || compareCode(a, b));
    case 'closing-asc':
      return list.sort(byClosingThenCode);
    case 'closing-desc':
      return list.sort(
        (a, b) => b.closingAt.getTime() - a.closingAt.getTime() || compareCode(a, b)
      );
    case 'default':
    default:
      return list.sort(
        (a, b) =>
          STATE_ORDER[computeState(a, clock)] - STATE_ORDER[computeState(b, clock)] ||
          byClosingThenCode(a, b)
      );
  }
}

module.exports = { compareCode, sortEvents, SORT_OPTIONS, STATE_ORDER };
