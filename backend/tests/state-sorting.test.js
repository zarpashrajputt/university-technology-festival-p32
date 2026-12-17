'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { computeState, countByState } = require('../src/domain/eventState');
const { sortEvents } = require('../src/domain/sorting');
const { parseMinuteDateTime } = require('../src/utils/time');

const at = (text) => parseMinuteDateTime(text, 'time');
const event = (code, opening, closing, extra = {}) => ({
  code,
  fee: 1000,
  openingAt: at(opening),
  closingAt: at(closing),
  publicationStatus: 'Published',
  format: 'Workshop',
  ...extra,
});

test('state boundaries: clock == opening is Open, clock == closing is Closed', () => {
  const e = event('EV1', '2027-01-10T09:00', '2027-01-12T09:00');
  assert.equal(computeState(e, at('2027-01-10T08:59')), 'Upcoming');
  assert.equal(computeState(e, at('2027-01-10T09:00')), 'Open');
  assert.equal(computeState(e, at('2027-01-12T08:59')), 'Open');
  assert.equal(computeState(e, at('2027-01-12T09:00')), 'Closed');
  assert.equal(computeState(e, at('2027-01-20T09:00')), 'Closed');
});

test('one clock jump can cross Upcoming -> Closed directly', () => {
  const e = event('EV1', '2027-01-10T09:00', '2027-01-12T09:00');
  assert.equal(computeState(e, at('2027-01-09T09:00')), 'Upcoming');
  assert.equal(computeState(e, at('2027-01-13T09:00')), 'Closed');
});

test('counts put drafts in their own bucket and sum to the total', () => {
  const clock = at('2027-01-11T09:00');
  const events = [
    event('D1', '2027-01-10T09:00', '2027-01-12T09:00', { publicationStatus: 'Draft' }),
    event('O1', '2027-01-10T09:00', '2027-01-12T09:00'),
    event('C1', '2027-01-05T09:00', '2027-01-06T09:00'),
    event('U1', '2027-01-13T09:00', '2027-01-14T09:00'),
  ];
  assert.deepEqual(countByState(events, clock), {
    Draft: 1,
    Upcoming: 1,
    Open: 1,
    Closed: 1,
    published: 3,
    total: 4,
  });
});

test('default order: Open, Closed, Upcoming; closing asc then code asc inside a state', () => {
  const clock = at('2027-01-11T09:00');
  const events = [
    event('U2', '2027-01-13T09:00', '2027-01-14T09:00'),
    event('C1', '2027-01-05T09:00', '2027-01-06T09:00'),
    event('O2', '2027-01-10T09:00', '2027-01-12T09:00'),
    event('U1', '2027-01-12T10:00', '2027-01-14T09:00'),
    event('O1', '2027-01-10T09:00', '2027-01-12T09:00'),
    event('O3', '2027-01-10T09:00', '2027-01-11T12:00'),
  ];
  const codes = sortEvents(events, clock, 'default').map((e) => e.code);
  assert.deepEqual(codes, ['O3', 'O1', 'O2', 'C1', 'U1', 'U2']);
});

test('explicit fee sort replaces state grouping; ties by code ascending as text', () => {
  const clock = at('2027-01-11T09:00');
  const events = [
    event('B10', '2027-01-13T09:00', '2027-01-14T09:00', { fee: 500 }),
    event('B2', '2027-01-10T09:00', '2027-01-12T09:00', { fee: 500 }),
    event('A1', '2027-01-05T09:00', '2027-01-06T09:00', { fee: 100 }),
  ];
  // Text comparison: "B10" < "B2".
  assert.deepEqual(sortEvents(events, clock, 'fee-asc').map((e) => e.code), ['A1', 'B10', 'B2']);
  assert.deepEqual(sortEvents(events, clock, 'fee-desc').map((e) => e.code), ['B10', 'B2', 'A1']);
});

test('closing sort ties break by code ascending in both directions', () => {
  const clock = at('2027-01-11T09:00');
  const events = [
    event('Z9', '2027-01-10T09:00', '2027-01-12T09:00'),
    event('A1', '2027-01-10T09:00', '2027-01-12T09:00'),
    event('M5', '2027-01-10T09:00', '2027-01-13T09:00'),
  ];
  assert.deepEqual(sortEvents(events, clock, 'closing-asc').map((e) => e.code), ['A1', 'Z9', 'M5']);
  assert.deepEqual(sortEvents(events, clock, 'closing-desc').map((e) => e.code), ['M5', 'A1', 'Z9']);
});
