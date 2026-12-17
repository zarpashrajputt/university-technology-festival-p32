'use strict';

const { badRequest } = require('./errors');

// Asia/Pakistan is UTC+05:00 year-round (no daylight saving).
const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Parse a date-time at minute precision.
 * Accepts ISO strings with an offset ("2027-01-10T09:00:00+05:00",
 * "2027-01-10T04:00:00Z") and naive strings ("2027-01-10T09:00"), which are
 * interpreted as Asia/Pakistan wall-clock time. Seconds other than :00 and
 * fractional seconds are rejected so every stored value is minute-precise.
 * Returns a Date (stored in MongoDB as a UTC instant).
 */
function parseMinuteDateTime(value, fieldName) {
  if (value instanceof Date) {
    assertMinutePrecision(value, fieldName);
    return new Date(value.getTime());
  }
  if (typeof value !== 'string' || value.trim() === '') {
    throw badRequest(`${fieldName} is required and must be a date-time.`);
  }
  const text = value.trim();
  const match = text.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})?$/i
  );
  if (!match) {
    throw badRequest(
      `${fieldName} must be a date-time such as 2027-01-10T09:00 (Asia/Pakistan time).`
    );
  }
  const [, y, mo, d, h, mi, sec, frac, offset] = match;
  if ((sec && sec !== '00') || (frac && Number(frac) !== 0)) {
    throw badRequest(`${fieldName} must use minute precision (seconds must be 00).`);
  }
  // Build a normalised ISO string; naive values are PKT wall-clock.
  let offsetText = '+05:00';
  if (offset) {
    offsetText = offset.toUpperCase() === 'Z' ? 'Z' : offset.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  }
  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:00${offsetText}`);
  if (Number.isNaN(date.getTime())) {
    throw badRequest(`${fieldName} is not a valid date-time.`);
  }
  // Reject overflow dates such as 2027-02-31 that Date would roll over.
  const pkt = toPKTParts(date);
  if (!offset || offsetText === '+05:00') {
    if (
      pkt.year !== Number(y) || pkt.month !== Number(mo) || pkt.day !== Number(d) ||
      pkt.hour !== Number(h) || pkt.minute !== Number(mi)
    ) {
      throw badRequest(`${fieldName} is not a valid date-time.`);
    }
  }
  assertMinutePrecision(date, fieldName);
  return date;
}

function assertMinutePrecision(date, fieldName) {
  if (Number.isNaN(date.getTime())) throw badRequest(`${fieldName} is not a valid date-time.`);
  if (date.getUTCSeconds() !== 0 || date.getUTCMilliseconds() !== 0) {
    throw badRequest(`${fieldName} must use minute precision (seconds must be 00).`);
  }
}

/**
 * Parse the festival first date ("YYYY-MM-DD", a PKT calendar date).
 * Returns the UTC instant of 00:00 PKT on that date, which is also the
 * exclusive deadline every event closing time must be strictly before.
 */
function parseFestivalFirstDate(value, fieldName = 'First festival date') {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    throw badRequest(`${fieldName} must be a date such as 2027-01-15.`);
  }
  const [y, mo, d] = value.trim().split('-').map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d) - PKT_OFFSET_MS);
  const parts = toPKTParts(date);
  if (parts.year !== y || parts.month !== mo || parts.day !== d) {
    throw badRequest(`${fieldName} is not a valid calendar date.`);
  }
  return date;
}

function toPKTParts(date) {
  const shifted = new Date(date.getTime() + PKT_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

const pad = (n) => String(n).padStart(2, '0');

/** "2027-01-15" in Asia/Pakistan. */
function toPKTDateString(date) {
  const p = toPKTParts(date);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** "2027-01-10 09:00 PKT" for display. */
function formatPKT(date) {
  if (!date) return null;
  const p = toPKTParts(new Date(date));
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)} PKT`;
}

/** The 3 consecutive festival dates (PKT date strings) from the first date. */
function festivalDateStrings(firstDate) {
  return [0, 1, 2].map((n) => toPKTDateString(new Date(firstDate.getTime() + n * DAY_MS)));
}

module.exports = {
  PKT_OFFSET_MS,
  DAY_MS,
  parseMinuteDateTime,
  parseFestivalFirstDate,
  toPKTDateString,
  formatPKT,
  festivalDateStrings,
};
