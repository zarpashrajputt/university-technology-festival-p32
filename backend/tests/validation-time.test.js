'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseMinuteDateTime,
  parseFestivalFirstDate,
  formatPKT,
  festivalDateStrings,
} = require('../src/utils/time');
const {
  normalizeEmail,
  validateEventCode,
  validateEventFields,
  validateEventWindow,
} = require('../src/utils/validation');

test('naive date-times are Asia/Pakistan wall-clock and stored as UTC', () => {
  const date = parseMinuteDateTime('2027-01-10T09:00', 'Opening time');
  assert.equal(date.toISOString(), '2027-01-10T04:00:00.000Z');
  assert.equal(formatPKT(date), '2027-01-10 09:00 PKT');
});

test('offset and Z date-times resolve to the same instant', () => {
  const pkt = parseMinuteDateTime('2027-01-10T09:00:00+05:00', 'Opening time');
  const utc = parseMinuteDateTime('2027-01-10T04:00:00Z', 'Opening time');
  assert.equal(pkt.getTime(), utc.getTime());
});

test('seconds other than :00 are rejected (minute precision)', () => {
  assert.throws(() => parseMinuteDateTime('2027-01-10T09:00:30', 'Opening time'), /minute precision/);
  assert.throws(() => parseMinuteDateTime('2027-02-31T09:00', 'Opening time'), /not a valid/);
});

test('festival first date is 00:00 PKT and yields 3 consecutive dates', () => {
  const firstDate = parseFestivalFirstDate('2027-01-15');
  assert.equal(firstDate.toISOString(), '2027-01-14T19:00:00.000Z');
  assert.deepEqual(festivalDateStrings(firstDate), ['2027-01-15', '2027-01-16', '2027-01-17']);
  assert.throws(() => parseFestivalFirstDate('2027-02-31'), /not a valid calendar date/);
});

test('emails are trimmed and lower-cased for case-insensitive uniqueness', () => {
  assert.equal(normalizeEmail('  Areeba@Example.COM '), 'areeba@example.com');
  assert.throws(() => normalizeEmail('not-an-email'), /valid email/);
});

test('event code must be uppercase letters/digits only', () => {
  assert.equal(validateEventCode('TECH101'), 'TECH101');
  assert.throws(() => validateEventCode('tech101'), /uppercase/);
  assert.throws(() => validateEventCode('TECH-101'), /uppercase/);
  assert.throws(() => validateEventCode(''), /uppercase/);
});

test('capacity and fee ranges are enforced as integers', () => {
  const base = {
    title: 'Robotics',
    description: 'Build a robot.',
    format: 'Workshop',
    capacity: 10,
    fee: 1000,
    openingAt: '2027-01-10T09:00',
    closingAt: '2027-01-12T09:00',
  };
  assert.equal(validateEventFields(base).capacity, 10);
  assert.throws(() => validateEventFields({ ...base, capacity: 0 }), /between 1 and 22/);
  assert.throws(() => validateEventFields({ ...base, capacity: 23 }), /between 1 and 22/);
  assert.throws(() => validateEventFields({ ...base, capacity: 2.5 }), /whole number/);
  assert.throws(() => validateEventFields({ ...base, fee: -1 }), /between 0 and 6500/);
  assert.throws(() => validateEventFields({ ...base, fee: 6501 }), /between 0 and 6500/);
  assert.throws(() => validateEventFields({ ...base, fee: 99.5 }), /whole number/);
  assert.throws(() => validateEventFields({ ...base, title: '   ' }), /must not be blank/);
  assert.throws(() => validateEventFields({ ...base, format: 'Seminar' }), /Workshop, Competition/);
});

test('window rules: opening < closing, closing strictly before festival midnight', () => {
  const festival = { firstDate: parseFestivalFirstDate('2027-01-15') };
  const ok = {
    openingAt: parseMinuteDateTime('2027-01-14T09:00', 'Opening time'),
    closingAt: parseMinuteDateTime('2027-01-14T23:59', 'Closing time'),
  };
  validateEventWindow(ok, festival); // one minute before midnight is allowed

  assert.throws(
    () =>
      validateEventWindow(
        { openingAt: ok.openingAt, closingAt: parseMinuteDateTime('2027-01-15T00:00', 'Closing time') },
        festival
      ),
    /strictly before 00:00/
  );
  assert.throws(
    () => validateEventWindow({ openingAt: ok.closingAt, closingAt: ok.closingAt }, festival),
    /Opening time must be before closing time/
  );
});
