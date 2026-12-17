'use strict';

const express = require('express');
const Event = require('../models/Event');
const { asyncHandler, badRequest } = require('../utils/errors');
const { requireObject, nonBlankString } = require('../utils/validation');
const { serializeUser, serializeFestival, serializeEvent } = require('../utils/serialize');
const { requireAuth, requireRole } = require('../middleware/auth');
const { getFestival } = require('../services/festivalService');
const { computeState } = require('../domain/eventState');
const { compareCode } = require('../domain/sorting');

const router = express.Router();

// Participant-only area. Organizers, judges and admin do not use these
// routes; judges in particular have no privileges beyond identity.
router.use(requireAuth, requireRole('participant'));

/** Participant Dashboard: personal details + currently Open published events. */
router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const festival = await getFestival();
    const published = await Event.find({ publicationStatus: 'Published' }).populate({
      path: 'organizer',
      select: 'name email role',
    });
    const openEvents = published
      .filter((event) => computeState(event, festival.clock) === 'Open')
      .sort((a, b) => a.closingAt.getTime() - b.closingAt.getTime() || compareCode(a, b));
    return res.json({
      user: serializeUser(req.user),
      festival: serializeFestival(festival),
      openEvents: openEvents.map((event) => serializeEvent(event, festival)),
    });
  })
);

/** My Profile: edit name and university only. */
router.patch(
  '/profile',
  asyncHandler(async (req, res) => {
    const body = requireObject(req.body);
    const forbiddenChanges = [];
    if (body.email !== undefined && String(body.email).trim().toLowerCase() !== req.user.email) {
      forbiddenChanges.push('email');
    }
    if (body.role !== undefined && body.role !== req.user.role) forbiddenChanges.push('role');
    if (body.division !== undefined && body.division !== req.user.division) {
      forbiddenChanges.push('division');
    }
    if (body.password !== undefined) forbiddenChanges.push('password');
    if (forbiddenChanges.length > 0) {
      throw badRequest(
        `Only name and university can be edited here. The following cannot be changed: ${forbiddenChanges.join(', ')}. Nothing was changed.`
      );
    }
    if (body.name !== undefined) {
      req.user.name = nonBlankString(body.name, 'Name', { maxLength: 200 });
    }
    if (body.university !== undefined) {
      req.user.university = nonBlankString(body.university, 'University', { maxLength: 300 });
    }
    await req.user.save();
    return res.json({ user: serializeUser(req.user) });
  })
);

module.exports = router;
