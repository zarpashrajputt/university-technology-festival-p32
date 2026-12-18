'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const RevokedToken = require('../models/RevokedToken');
const { config } = require('../config');
const { unauthorized, forbidden } = require('../utils/errors');

const COOKIE_NAME = 'auth_token';

function signToken(user) {
  if (!config.jwtSecret) throw new Error('JWT_SECRET is not configured.');
  return jwt.sign({ sub: String(user._id), role: user.role }, config.jwtSecret, {
    jwtid: crypto.randomUUID(),
    expiresIn: config.jwtExpiresIn,
  });
}

function setAuthCookie(res, token) {
  const production = config.nodeEnv === 'production';
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: production, // HTTPS only in production (Render/Railway + Vercel/Netlify)
    sameSite: production ? 'none' : 'lax', // cross-site SPA <-> API in production
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearAuthCookie(res) {
  const production = config.nodeEnv === 'production';
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: production,
    sameSite: production ? 'none' : 'lax',
    path: '/',
  });
}

function extractToken(req) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) return header.slice('Bearer '.length).trim();
  if (req.cookies && req.cookies[COOKIE_NAME]) return req.cookies[COOKIE_NAME];
  return null;
}

async function loadUserFromToken(req) {
  const token = extractToken(req);
  if (!token) return null;
  const payload = jwt.verify(token, config.jwtSecret);
  // A logged-out session's jti is denylisted: replaying that exact token
  // (cookie or Bearer) must fail even though its signature is still valid.
  // Tokens issued before jti existed have no jti and are rejected too.
  if (!payload.jti) return null;
  const revoked = await RevokedToken.exists({ jti: payload.jti });
  if (revoked) return null;
  // Role is re-read from the database on every request, so a token can
  // never grant more than the account currently holds.
  const user = await User.findById(payload.sub);
  return user || null;
}

/** Requires a signed-in user of any role. */
async function requireAuth(req, res, next) {
  try {
    const user = await loadUserFromToken(req);
    if (!user) return next(unauthorized('You must sign in to do this.'));
    req.user = user;
    return next();
  } catch {
    return next(unauthorized('Your session is invalid or has expired. Please sign in again.'));
  }
}

/** Attaches req.user when a valid session exists; otherwise anonymous. */
async function optionalAuth(req, res, next) {
  try {
    req.user = await loadUserFromToken(req);
  } catch {
    req.user = null;
  }
  return next();
}

/**
 * Backend authorization for a route. Judge accounts pass requireAuth (they
 * may sign in and see their identity) but fail every organizer/admin guard.
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(unauthorized('You must sign in to do this.'));
    if (!roles.includes(req.user.role)) {
      return next(
        forbidden(
          `This action requires the ${roles.join(' or ')} role. Your account role is ${req.user.role}, so nothing was changed.`
        )
      );
    }
    return next();
  };
}

/** Denylist the session token carried by this request, if any. */
async function revokeSessionToken(req) {
  const token = extractToken(req);
  if (!token) return;
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return; // already invalid/expired: nothing to revoke
  }
  if (!payload.jti) return;
  await RevokedToken.updateOne(
    { jti: payload.jti },
    {
      $setOnInsert: {
        jti: payload.jti,
        user: payload.sub,
        expiresAt: payload.exp ? new Date(payload.exp * 1000) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    },
    { upsert: true }
  );
}

module.exports = {
  COOKIE_NAME,
  revokeSessionToken,
  signToken,
  setAuthCookie,
  clearAuthCookie,
  requireAuth,
  optionalAuth,
  requireRole,
};
