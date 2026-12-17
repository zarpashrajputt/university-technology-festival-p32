'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  maxConcurrency,
  checkSameFeeCompetitionConstraint,
} = require('../src/domain/constraint');
const { parseMinuteDateTime } = require('../src/utils/time');

const at = (text) => parseMinuteDateTime(text, 'time');
const competition = (code, fee, opening, closing, publicationStatus = 'Published') => ({
  code,
  format: 'Competition',
  fee,
  openingAt: at(opening),
  closingAt: at(closing),
  publicationStatus,
});

test('two overlapping same-fee competitions are allowed', () => {
  const existing = [competition('COMP1', 1000, '2027-01-10T09:00', '2027-01-12T09:00')];
  const candidate = competition('COMP2', 1000, '2027-01-11T09:00', '2027-01-13T09:00');
  const result = checkSameFeeCompetitionConstraint(candidate, existing);
  assert.equal(result.ok, true);
  assert.equal(result.maxConcurrency, 2);
});

test('a third overlapping same-fee competition is rejected with a clear reason', () => {
  const existing = [
    competition('COMP1', 1000, '2027-01-10T09:00', '2027-01-12T09:00'),
    competition('COMP2', 1000, '2027-01-10T10:00', '2027-01-12T10:00'),
  ];
  const candidate = competition('COMP3', 1000, '2027-01-11T09:00', '2027-01-11T12:00');
  const result = checkSameFeeCompetitionConstraint(candidate, existing);
  assert.equal(result.ok, false);
  assert.equal(result.maxConcurrency, 3);
  assert.match(result.reason, /at most 2 published competitions with the same fee \(PKR 1000\)/);
});

test('windows touching exactly at a closing time do not overlap (half-open)', () => {
  const existing = [
    competition('COMP1', 500, '2027-01-10T09:00', '2027-01-10T12:00'),
    competition('COMP2', 500, '2027-01-10T09:00', '2027-01-10T12:00'),
  ];
  // Opens at the exact minute both others close: concurrency stays 2.
  const candidate = competition('COMP3', 500, '2027-01-10T12:00', '2027-01-10T15:00');
  const result = checkSameFeeCompetitionConstraint(candidate, existing);
  assert.equal(result.ok, true);
  assert.equal(result.maxConcurrency, 2);
});

test('one minute before the touching point does overlap and is rejected', () => {
  const existing = [
    competition('COMP1', 500, '2027-01-10T09:00', '2027-01-10T12:00'),
    competition('COMP2', 500, '2027-01-10T09:00', '2027-01-10T12:00'),
  ];
  const candidate = competition('COMP3', 500, '2027-01-10T11:59', '2027-01-10T15:00');
  assert.equal(checkSameFeeCompetitionConstraint(candidate, existing).ok, false);
});

test('different-fee competitions do not count against each other', () => {
  const existing = [
    competition('COMP1', 1000, '2027-01-10T09:00', '2027-01-12T09:00'),
    competition('COMP2', 1000, '2027-01-10T09:00', '2027-01-12T09:00'),
  ];
  const candidate = competition('COMP3', 1500, '2027-01-10T09:00', '2027-01-12T09:00');
  assert.equal(checkSameFeeCompetitionConstraint(candidate, existing).ok, true);
});

test('workshops are exempt, even with the same fee and window', () => {
  const existing = [
    competition('COMP1', 1000, '2027-01-10T09:00', '2027-01-12T09:00'),
    competition('COMP2', 1000, '2027-01-10T09:00', '2027-01-12T09:00'),
  ];
  const workshop = { ...competition('WORK1', 1000, '2027-01-10T09:00', '2027-01-12T09:00'), format: 'Workshop' };
  const result = checkSameFeeCompetitionConstraint(workshop, existing);
  assert.equal(result.ok, true);
  assert.equal(result.exempt, true);
});

test('future windows count: the whole calendar is checked, not just "now"', () => {
  const existing = [
    competition('COMP1', 2000, '2027-03-01T09:00', '2027-03-03T09:00'),
    competition('COMP2', 2000, '2027-03-02T09:00', '2027-03-04T09:00'),
  ];
  const candidate = competition('COMP3', 2000, '2027-03-02T12:00', '2027-03-02T18:00');
  assert.equal(checkSameFeeCompetitionConstraint(candidate, existing).ok, false);
});

test('editing a published competition into a violation is rejected; touching is fine', () => {
  const others = [
    competition('COMP1', 1000, '2027-01-10T09:00', '2027-01-12T09:00'),
    competition('COMP2', 1000, '2027-01-10T09:00', '2027-01-12T09:00'),
  ];
  const movedIntoOverlap = competition('COMP3', 1000, '2027-01-11T09:00', '2027-01-13T09:00');
  assert.equal(checkSameFeeCompetitionConstraint(movedIntoOverlap, others).ok, false);

  const movedToTouch = competition('COMP3', 1000, '2027-01-12T09:00', '2027-01-13T09:00');
  assert.equal(checkSameFeeCompetitionConstraint(movedToTouch, others).ok, true);

  const feeChangedAway = competition('COMP3', 1200, '2027-01-11T09:00', '2027-01-13T09:00');
  assert.equal(checkSameFeeCompetitionConstraint(feeChangedAway, others).ok, true);
});

test('unpublishing releases the slot immediately', () => {
  const candidate = competition('COMP3', 1000, '2027-01-11T09:00', '2027-01-11T12:00');
  const bothPublished = [
    competition('COMP1', 1000, '2027-01-10T09:00', '2027-01-12T09:00'),
    competition('COMP2', 1000, '2027-01-10T09:00', '2027-01-12T09:00'),
  ];
  assert.equal(checkSameFeeCompetitionConstraint(candidate, bothPublished).ok, false);
  // After COMP2 is unpublished it is no longer in the published set.
  assert.equal(checkSameFeeCompetitionConstraint(candidate, [bothPublished[0]]).ok, true);
});

test('sweep-line handles staggered windows and reports the peak', () => {
  const windows = [
    competition('A1', 100, '2027-01-10T09:00', '2027-01-10T10:00'),
    competition('A2', 100, '2027-01-10T09:30', '2027-01-10T10:30'),
    competition('A3', 100, '2027-01-10T10:00', '2027-01-10T11:00'),
  ];
  // A1 ends exactly when A3 starts, so the peak is 2, never 3.
  assert.equal(maxConcurrency(windows).maxConcurrency, 2);
});
