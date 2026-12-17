'use strict';

const express = require('express');
const bcrypt = require('bcrypt');
const User = require('../models/User');
const Event = require('../models/Event');
const { asyncHandler, badRequest, conflict } = require('../utils/errors');
const {
  requireObject,
  nonBlankString,
  normalizeEmail,
  validatePassword,
  enumValue,
  substringRegex,
  ROLES,
} = require('../utils/validation');
const { serializeUser, serializeFestival } = require('../utils/serialize');
const { requireAuth, requireRole } = require('../middleware/auth');
const festivalService = require('../services/festivalService');
const { countByState } = require('../domain/eventState');

const router = express.Router();

// Admin-only area. Organizers, judges and participants are rejected here
// on the backend regardless of what any frontend shows them.
router.use(requireAuth, requireRole('admin'));

/**
 * Admin Dashboard: festival configuration + clock, account totals by role,
 * festival-wide event totals by state including Draft.
 */
router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const festival = await festivalService.getFestival();
    const [users, events] = await Promise.all([
      User.find().select('role').lean(),
      Event.find().lean(),
    ]);
    const accountTotals = { participant: 0, organizer: 0, judge: 0, admin: 0, total: users.length };
    for (const user of users) accountTotals[user.role] += 1;
    return res.json({
      festival: serializeFestival(festival),
      clock: festival.clock.toISOString(),
      clockPKT: serializeFestival(festival).clockPKT,
      accountTotals,
      eventTotals: countByState(events, festival.clock),
    });
  })
);

/** Configure festival title / first date / clock. */
router.patch(
  '/festival',
  asyncHandler(async (req, res) => {
    const festival = await festivalService.configureFestival(req.body);
    return res.json({ festival: serializeFestival(festival) });
  })
);

/** Advance Clock (strictly later only). */
router.post(
  '/festival/advance-clock',
  asyncHandler(async (req, res) => {
    const festival = await festivalService.advanceClock(req.body);
    return res.json({ festival: serializeFestival(festival) });
  })
);

/** Users: search by name/email, filter by role. */
router.get(
  '/users',
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const role = req.query.role === undefined || req.query.role === '' ? 'all' : req.query.role;
    if (role !== 'all' && !ROLES.includes(role)) {
      throw badRequest(`Role filter must be one of: all, ${ROLES.join(', ')}.`);
    }
    const filter = {};
    if (role !== 'all') filter.role = role;
    if (search) {
      const regex = substringRegex(search);
      filter.$or = [{ name: regex }, { email: regex }];
    }
    const users = await User.find(filter).sort({ role: 1, name: 1 });
    return res.json({ users: users.map(serializeUser), total: users.length });
  })
);

/** Create User: organizer or judge only (admin is seeded, participants self-register). */
router.post(
  '/users',
  asyncHandler(async (req, res) => {
    const body = requireObject(req.body);
    const role = enumValue(body.role, 'Role', ['organizer', 'judge']);
    const name = nonBlankString(body.name, 'Name', { maxLength: 200 });
    const email = normalizeEmail(body.email);
    const password = validatePassword(body.password);
    const university =
      body.university === undefined || body.university === null || body.university === ''
        ? null
        : nonBlankString(body.university, 'University', { maxLength: 300 });
    if (body.division !== undefined && body.division !== null && body.division !== '') {
      throw badRequest('Division applies to participants only and cannot be set for organizer or judge accounts.');
    }

    const existing = await User.findOne({ email }).select('_id').lean();
    if (existing) {
      throw conflict(
        'An account with this email already exists. Emails must be unique across all roles.'
      );
    }

    const user = await User.create({
      name,
      email,
      passwordHash: await bcrypt.hash(password, 12),
      role,
      university,
      division: null,
    });
    return res.status(201).json({ user: serializeUser(user) });
  })
);

module.exports = router;
