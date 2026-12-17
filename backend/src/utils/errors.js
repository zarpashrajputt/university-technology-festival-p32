'use strict';

class ApiError extends Error {
  constructor(status, message, code = 'BAD_REQUEST', details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const badRequest = (message, details) => new ApiError(400, message, 'VALIDATION_ERROR', details);
const unauthorized = (message = 'You must sign in to do this.') =>
  new ApiError(401, message, 'UNAUTHORIZED');
const forbidden = (message) => new ApiError(403, message, 'FORBIDDEN');
const notFound = (message = 'Not found.') => new ApiError(404, message, 'NOT_FOUND');
const conflict = (message, details) => new ApiError(409, message, 'CONFLICT', details);

// Express 5 forwards rejected promises automatically, but wrapping keeps
// behaviour identical if the app is ever mounted under Express 4.
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { ApiError, badRequest, unauthorized, forbidden, notFound, conflict, asyncHandler };
