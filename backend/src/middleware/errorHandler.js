'use strict';

const { ApiError } = require('../utils/errors');

function notFoundHandler(req, res) {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `No route matches ${req.method} ${req.originalUrl}.` },
  });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
    });
  }

  // MongoDB duplicate key (unique email across roles / unique event code).
  if (err && err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0];
    const message =
      field === 'email'
        ? 'An account with this email already exists. Emails must be unique across all roles.'
        : field === 'code'
          ? 'An event with this code already exists. Event codes must be unique.'
          : 'That value already exists and must be unique.';
    return res.status(409).json({ error: { code: 'CONFLICT', message } });
  }

  if (err && err.name === 'ValidationError') {
    const message = Object.values(err.errors)
      .map((e) => e.message)
      .join(' ');
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message } });
  }

  if (err && err.type === 'entity.parse.failed') {
    return res
      .status(400)
      .json({ error: { code: 'VALIDATION_ERROR', message: 'Request body must be valid JSON.' } });
  }

  console.error(err);
  return res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on the server. Nothing was changed.' },
  });
}

module.exports = { notFoundHandler, errorHandler };
