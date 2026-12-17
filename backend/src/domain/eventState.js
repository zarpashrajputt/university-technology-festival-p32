'use strict';

/**
 * Registration state is COMPUTED from the stored festival clock, never
 * stored and never derived from real time:
 *   Upcoming  clock < opening
 *   Open      opening <= clock < closing
 *   Closed    clock >= closing
 */
function computeState(event, clock) {
  const t = clock.getTime();
  if (t < event.openingAt.getTime()) return 'Upcoming';
  if (t < event.closingAt.getTime()) return 'Open';
  return 'Closed';
}

/** Display state: drafts report "Draft"; published events report their computed state. */
function displayState(event, clock) {
  if (event.publicationStatus === 'Draft') return 'Draft';
  return computeState(event, clock);
}

/**
 * Totals by state. Draft is its own bucket; Upcoming/Open/Closed count
 * published events only, so the four buckets always sum to `total`.
 */
function countByState(events, clock) {
  const counts = { Draft: 0, Upcoming: 0, Open: 0, Closed: 0, published: 0, total: 0 };
  for (const event of events) {
    counts.total += 1;
    if (event.publicationStatus === 'Draft') {
      counts.Draft += 1;
    } else {
      counts.published += 1;
      counts[computeState(event, clock)] += 1;
    }
  }
  return counts;
}

module.exports = { computeState, displayState, countByState };
