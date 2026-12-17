'use strict';

/**
 * ASSIGNED CONSTRAINT (profile P32)
 * ----------------------------------
 * Among PUBLISHED Competitions with the same fee, at most 2 registration
 * windows may overlap at any instant, across the whole calendar including
 * future windows. Windows are half-open [opening, closing): a window that
 * opens exactly when another closes does NOT overlap it. Workshops exempt.
 *
 * Enforcement: sweep-line over every start/end point, processing ENDS
 * BEFORE STARTS at equal timestamps (that ordering is what makes touching
 * windows non-overlapping).
 */

const MAX_OVERLAPPING_SAME_FEE_COMPETITIONS = 2;

/**
 * Maximum number of half-open windows covering any single instant.
 * @param {Array<{openingAt: Date, closingAt: Date}>} windows
 * @returns {{maxConcurrency: number, peakAt: Date|null}}
 */
function maxConcurrency(windows) {
  const points = [];
  for (const w of windows) {
    points.push({ time: w.openingAt.getTime(), kind: 'start' });
    points.push({ time: w.closingAt.getTime(), kind: 'end' });
  }
  // Sort by time; at equal timestamps ends (order 0) before starts (order 1).
  points.sort((a, b) => a.time - b.time || (a.kind === 'end' ? 0 : 1) - (b.kind === 'end' ? 0 : 1));

  let current = 0;
  let max = 0;
  let peakAt = null;
  for (const point of points) {
    if (point.kind === 'end') {
      current -= 1;
    } else {
      current += 1;
      if (current > max) {
        max = current;
        peakAt = new Date(point.time);
      }
    }
  }
  return { maxConcurrency: max, peakAt };
}

/**
 * Check a candidate event (as it would exist after publish/edit) against
 * the other published competitions.
 *
 * @param {object} candidate  {code, format, fee, openingAt, closingAt, publicationStatus}
 * @param {Array<object>} otherPublishedCompetitions  published competitions
 *        excluding the candidate itself (any fee; filtered here)
 * @returns {{ok: boolean, exempt: boolean, maxConcurrency: number, peakAt: Date|null, reason: string|null}}
 */
function checkSameFeeCompetitionConstraint(candidate, otherPublishedCompetitions) {
  if (candidate.format !== 'Competition' || candidate.publicationStatus !== 'Published') {
    return { ok: true, exempt: true, maxConcurrency: 0, peakAt: null, reason: null };
  }
  const sameFee = otherPublishedCompetitions.filter(
    (e) =>
      e.format === 'Competition' &&
      e.publicationStatus === 'Published' &&
      e.fee === candidate.fee &&
      e.code !== candidate.code
  );
  const { maxConcurrency: max, peakAt } = maxConcurrency([...sameFee, candidate]);
  const ok = max <= MAX_OVERLAPPING_SAME_FEE_COMPETITIONS;
  return {
    ok,
    exempt: false,
    maxConcurrency: max,
    peakAt,
    reason: ok
      ? null
      : `Cannot publish this competition: at most ${MAX_OVERLAPPING_SAME_FEE_COMPETITIONS} published ` +
        `competitions with the same fee (PKR ${candidate.fee}) may have overlapping registration ` +
        `windows at any time, and this window would make ${max} overlap. ` +
        'Change the fee or the opening/closing times, or unpublish one of the overlapping competitions first.',
  };
}

module.exports = { MAX_OVERLAPPING_SAME_FEE_COMPETITIONS, maxConcurrency, checkSameFeeCompetitionConstraint };
