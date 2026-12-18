'use strict';

const express = require('express');
const { asyncHandler } = require('../utils/errors');
const { serializeFestival, serializeEvent } = require('../utils/serialize');
const { optionalAuth } = require('../middleware/auth');
const eventService = require('../services/eventService');
const registrationService = require('../services/registrationService');

const router = express.Router();

/** Home: festival, stored clock, total published, next 3 closing after the clock. */
router.get(
  '/festival',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { festival, totalPublishedEvents, nextEvents } = await eventService.getHomeData();
    const summaries = await registrationService.registrationSummaries(nextEvents, req.user);
    return res.json({
      festival: serializeFestival(festival),
      totalPublishedEvents,
      nextEvents: nextEvents.map((event) => serializeEvent(event, festival, summaries.get(String(event._id)))),
    });
  })
);

/** Events catalog: published only, search/filter/sort, 6 per page. */
router.get(
  '/events',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const result = await eventService.listPublicEvents(req.query);
    const summaries = await registrationService.registrationSummaries(result.events, req.user);
    return res.json({
      festival: serializeFestival(result.festival),
      events: result.events.map((event) => serializeEvent(event, result.festival, summaries.get(String(event._id)))),
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
      totalPages: result.totalPages,
    });
  })
);

/** Event details. Drafts: owner and admin only (404 for everyone else). */
router.get(
  '/events/:code',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { event, festival } = await eventService.getEventForViewer(req.params.code, req.user);
    const summaries = await registrationService.registrationSummaries([event], req.user);
    return res.json({
      festival: serializeFestival(festival),
      event: serializeEvent(event, festival, summaries.get(String(event._id))),
    });
  })
);

module.exports = router;
