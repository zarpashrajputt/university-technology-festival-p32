'use strict';

const express = require('express');
const bcrypt = require('bcrypt');
const User = require('../models/User');
const { asyncHandler, badRequest, conflict, unauthorized } = require('../utils/errors');
const {
  requireObject,
  nonBlankString,
  normalizeEmail,
  validatePassword,
  enumValue,
  DIVISIONS,
} = require('../utils/validation');
const { serializeUser } = require('../utils/serialize');
const { signToken, setAuthCookie, clearAuthCookie, requireAuth, revokeSessionToken } = require('../middleware/auth');

const router = express.Router();
const BCRYPT_ROUNDS = 12;
// Compared against when the email does not exist, so sign-in timing does
// not reveal whether an account exists. This is not a real credential.
const DUMMY_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEeO7ZBpJkJkJkJkJkJkJkJkJkJkJkJkJkJu';

async function issueSession(res, user, status = 200) {
  const token = signToken(user);
  setAuthCookie(res, token);
  return res.status(status).json({ user: serializeUser(user) });
}

/**
 * Public self-registration: PARTICIPANTS ONLY.
 * Organizer/judge accounts are admin-created; admin is seeded. Any attempt
 * to self-register another role is rejected and creates nothing.
 */
router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const body = requireObject(req.body);
    if (body.role !== undefined && body.role !== 'participant') {
      throw badRequest(
        'Public registration is for participants only. Organizer and judge accounts are created by the admin.'
      );
    }
    const name = nonBlankString(body.name, 'Name', { maxLength: 200 });
    const email = normalizeEmail(body.email);
    const password = validatePassword(body.password);
    const university = nonBlankString(body.university, 'University', { maxLength: 300 });
    const division = enumValue(
      typeof body.division === 'string' ? body.division.trim().toUpperCase() : body.division,
      'Division',
      DIVISIONS
    );

    const existing = await User.findOne({ email }).select('_id').lean();
    if (existing) {
      throw conflict(
        'An account with this email already exists. Emails must be unique across all roles.'
      );
    }

    const user = await User.create({
      name,
      email,
      passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
      role: 'participant',
      university,
      division,
    });
    return issueSession(res, user, 201);
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const body = requireObject(req.body);
    const email = normalizeEmail(body.email);
    if (typeof body.password !== 'string' || body.password === '') {
      throw badRequest('Password is required.');
    }
    const user = await User.findOne({ email }).select('+passwordHash');
    const passwordOk = await bcrypt.compare(body.password, user ? user.passwordHash : DUMMY_HASH);
    if (!user || !passwordOk) {
      throw unauthorized('Invalid email or password.');
    }
    return issueSession(res, user);
  })
);

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    // Invalidate the current session server-side (jti denylist), then
    // clear the cookie. Replaying the old token now returns 401.
    await revokeSessionToken(req);
    clearAuthCookie(res);
    return res.json({ message: 'Signed out.' });
  })
);

/** Identity of the signed-in account. This is all a judge can access beyond public pages. */
router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => res.json({ user: serializeUser(req.user) }))
);

module.exports = router;
