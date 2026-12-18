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
const registrationService = require('../services/registrationService');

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
    const summaries = await registrationService.registrationSummaries(openEvents, req.user);
    const mine = await registrationService.myEntries(req.user);
    return res.json({
      user: serializeUser(req.user),
      festival: serializeFestival(festival),
      openEvents: openEvents.map((event) => serializeEvent(event, festival, summaries.get(String(event._id)))),
      confirmedCount: mine.confirmedCount,
      remainingAllowance: mine.remainingAllowance,
      unreadCount: await registrationService.unreadCount(req.user),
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


/* ---- Task 2: entries, teams, invitations, notifications ---- */
router.post('/events/:code/entry', asyncHandler(async (req, res) => {
  const { entry } = await registrationService.requestWorkshopPlace(req.user, req.params.code);
  return res.status(201).json({ entry });
}));
router.get('/entries', asyncHandler(async (req, res) => {
  const result = await registrationService.myEntries(req.user);
  return res.json({ ...result, festival: serializeFestival(result.festival) });
}));
router.post('/entries/:id/withdraw', asyncHandler(async (req, res) => {
  const result = await registrationService.withdrawEntry(req.user, req.params.id, req.body || {});
  return res.json(result);
}));
router.post('/teams', asyncHandler(async (req, res) => {
  const result = await registrationService.formTeam(req.user, req.body);
  return res.status(201).json(result);
}));
router.get('/teams', asyncHandler(async (req, res) => {
  const result = await registrationService.listMyTeams(req.user);
  return res.json({ teams: result.teams, festival: serializeFestival(result.festival) });
}));
router.post('/teams/:id/invite', asyncHandler(async (req, res) => {
  return res.status(201).json(await registrationService.invite(req.user, req.params.id, req.body));
}));
router.post('/teams/:id/leave', asyncHandler(async (req, res) => {
  return res.json(await registrationService.leaveTeam(req.user, req.params.id));
}));
router.post('/teams/:id/transfer', asyncHandler(async (req, res) => {
  return res.json(await registrationService.transferCaptain(req.user, req.params.id, req.body));
}));
router.post('/teams/:id/submit', asyncHandler(async (req, res) => {
  return res.status(201).json(await registrationService.submitTeamEntry(req.user, req.params.id));
}));
router.get('/invitations', asyncHandler(async (req, res) => {
  const result = await registrationService.listInvitations(req.user);
  return res.json({ received: result.received, sent: result.sent, festival: serializeFestival(result.festival) });
}));
router.post('/invitations/:id/accept', asyncHandler(async (req, res) => {
  return res.json(await registrationService.respondInvitation(req.user, req.params.id, true));
}));
router.post('/invitations/:id/decline', asyncHandler(async (req, res) => {
  return res.json(await registrationService.respondInvitation(req.user, req.params.id, false));
}));
router.post('/invitations/:id/revoke', asyncHandler(async (req, res) => {
  return res.json(await registrationService.revokeInvitation(req.user, req.params.id));
}));
router.get('/notifications', asyncHandler(async (req, res) => {
  return res.json(await registrationService.listNotifications(req.user));
}));
router.get('/notifications/unread-count', asyncHandler(async (req, res) => {
  return res.json({ unreadCount: await registrationService.unreadCount(req.user) });
}));
router.post('/notifications/read-all', asyncHandler(async (req, res) => {
  return res.json(await registrationService.markAllNotificationsRead(req.user));
}));
router.post('/notifications/:id/read', asyncHandler(async (req, res) => {
  return res.json(await registrationService.markNotificationRead(req.user, req.params.id));
}));

module.exports = router;
