'use strict';

const express = require('express');
const Event = require('../models/Event');
const { asyncHandler } = require('../utils/errors');
const { serializeFestival, serializeEvent } = require('../utils/serialize');
const { requireAuth, requireRole } = require('../middleware/auth');
const { getFestival } = require('../services/festivalService');
const eventService = require('../services/eventService');
const { countByState } = require('../domain/eventState');

const router = express.Router();

// Organizer-only area. Admin manages the festival/users, not events;
// judges and participants have no access here at all.
router.use(requireAuth, requireRole('organizer'));

/** Organizer Dashboard: counts of own events by state including Draft, plus the clock. */
router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const festival = await getFestival();
    const ownEvents = await Event.find({ organizer: req.user._id }).lean();
    return res.json({
      festival: serializeFestival(festival),
      clock: festival.clock.toISOString(),
      clockPKT: serializeFestival(festival).clockPKT,
      counts: countByState(ownEvents, festival.clock),
      recentEvents: ownEvents.slice(-5).reverse().map((event) => serializeEvent(event, festival)),
    });
  })
);

/** Manage Events: own events (drafts included), search by title or code. */
router.get(
  '/events',
  asyncHandler(async (req, res) => {
    const { festival, events } = await eventService.listOwnEvents(req.user, req.query);
    return res.json({
      festival: serializeFestival(festival),
      events: events.map((event) => serializeEvent(event, festival)),
      total: events.length,
    });
  })
);

/** Create Event (always starts as Draft). */
router.post(
  '/events',
  asyncHandler(async (req, res) => {
    const { event, festival } = await eventService.createEvent(req.user, req.body);
    await eventService.populateOrganizer(event);
    return res.status(201).json({ event: serializeEvent(event, festival) });
  })
);

/** Save (edit own event). */
router.patch(
  '/events/:code',
  asyncHandler(async (req, res) => {
    const { event, festival } = await eventService.updateEvent(req.user, req.params.code, req.body);
    await eventService.populateOrganizer(event);
    return res.json({ event: serializeEvent(event, festival) });
  })
);

router.post(
  '/events/:code/publish',
  asyncHandler(async (req, res) => {
    const { event, festival } = await eventService.publishEvent(req.user, req.params.code);
    await eventService.populateOrganizer(event);
    return res.json({
      event: serializeEvent(event, festival),
      festival: serializeFestival(festival),
    });
  })
);

router.post(
  '/events/:code/unpublish',
  asyncHandler(async (req, res) => {
    const { event, festival } = await eventService.unpublishEvent(req.user, req.params.code);
    await eventService.populateOrganizer(event);
    return res.json({
      event: serializeEvent(event, festival),
      festival: serializeFestival(festival),
    });
  })
);

module.exports = router;
