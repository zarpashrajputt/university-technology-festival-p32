'use strict';

const { badRequest } = require('./errors');
const { parseMinuteDateTime } = require('./time');

const ROLES = ['participant', 'organizer', 'judge', 'admin'];
const DIVISIONS = ['A', 'B', 'C'];
const FORMATS = ['Workshop', 'Competition'];
const EVENT_CODE_PATTERN = /^[A-Z0-9]+$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function requireObject(body, what = 'Request body') {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest(`${what} must be a JSON object.`);
  }
  return body;
}

function nonBlankString(value, fieldName, { maxLength = 500 } = {}) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw badRequest(`${fieldName} is required and must not be blank.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw badRequest(`${fieldName} must be at most ${maxLength} characters.`);
  }
  return trimmed;
}

/** Emails are trimmed and stored lower-cased, so uniqueness is case-insensitive. */
function normalizeEmail(value, fieldName = 'Email') {
  const email = nonBlankString(value, fieldName, { maxLength: 254 }).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    throw badRequest(`${fieldName} must be a valid email address.`);
  }
  return email;
}

function validatePassword(value) {
  if (typeof value !== 'string' || value.length < 8) {
    throw badRequest('Password is required and must be at least 8 characters long.');
  }
  if (value.length > 128) throw badRequest('Password must be at most 128 characters long.');
  return value;
}

function integerInRange(value, fieldName, min, max) {
  let num = value;
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) num = Number(value.trim());
  if (typeof num !== 'number' || !Number.isInteger(num)) {
    throw badRequest(`${fieldName} must be a whole number between ${min} and ${max}.`);
  }
  if (num < min || num > max) {
    throw badRequest(`${fieldName} must be between ${min} and ${max}.`);
  }
  return num;
}

function enumValue(value, fieldName, allowed) {
  if (typeof value !== 'string' || !allowed.includes(value.trim())) {
    throw badRequest(`${fieldName} must be one of: ${allowed.join(', ')}.`);
  }
  return value.trim();
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Case-insensitive substring matcher for a trimmed search term. */
function substringRegex(term) {
  return new RegExp(escapeRegExp(term.trim()), 'i');
}

/**
 * Validate the editable event fields present in `body` and return them
 * normalised. With `partial: true` missing fields are skipped (the caller
 * merges with the stored event, then validates the merged window).
 */
function validateEventFields(body, { partial = false } = {}) {
  requireObject(body);
  const out = {};
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined;

  if (!partial || has('title')) out.title = nonBlankString(body.title, 'Title', { maxLength: 200 });
  if (!partial || has('description')) {
    out.description = nonBlankString(body.description, 'Description', { maxLength: 5000 });
  }
  if (!partial || has('format')) out.format = enumValue(body.format, 'Format', FORMATS);
  if (!partial || has('capacity')) out.capacity = integerInRange(body.capacity, 'Capacity', 1, 22);
  if (!partial || has('fee')) out.fee = integerInRange(body.fee, 'Fee', 0, 6500);
  if (!partial || has('openingAt')) out.openingAt = parseMinuteDateTime(body.openingAt, 'Opening time');
  if (!partial || has('closingAt')) out.closingAt = parseMinuteDateTime(body.closingAt, 'Closing time');
  return out;
}

function validateEventCode(value) {
  if (typeof value !== 'string' || !EVENT_CODE_PATTERN.test(value)) {
    throw badRequest(
      'Event code is required and may contain only uppercase letters and digits (for example TECH101).'
    );
  }
  return value;
}

/**
 * Window rules shared by create/edit/publish:
 * opening < closing, and closing strictly before 00:00 PKT on the first
 * festival date (festival.firstDate is stored as exactly that instant).
 */
function validateEventWindow(event, festival) {
  if (!(event.openingAt.getTime() < event.closingAt.getTime())) {
    throw badRequest('Opening time must be before closing time.');
  }
  if (!(event.closingAt.getTime() < festival.firstDate.getTime())) {
    throw badRequest(
      'Closing time must be strictly before 00:00 (Asia/Pakistan) on the first festival date.'
    );
  }
}

module.exports = {
  ROLES,
  DIVISIONS,
  FORMATS,
  EVENT_CODE_PATTERN,
  requireObject,
  nonBlankString,
  normalizeEmail,
  validatePassword,
  integerInRange,
  enumValue,
  escapeRegExp,
  substringRegex,
  validateEventFields,
  validateEventCode,
  validateEventWindow,
};
