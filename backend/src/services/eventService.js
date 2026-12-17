'use strict';

const Event = require('../models/Event');
const { badRequest, conflict, forbidden, notFound } = require('../utils/errors');
const {
  requireObject,
  validateEventCode,
  validateEventFields,
  validateEventWindow,
  substringRegex,
  FORMATS,
} = require('../utils/validation');
const { formatPKT } = require('../utils/time');
const { computeState } = require('../domain/eventState');
const { checkSameFeeCompetitionConstraint } = require('../domain/constraint');
const { sortEvents, compareCode, SORT_OPTIONS } = require('../domain/sorting');
const { mutationMutex } = require('../utils/mutex');
const { runInTransaction } = require('./transaction');
const { getFestival } = require('./festivalService');

const PAGE_SIZE = 6;
const RESTRICTED_AFTER_OPENING = ['capacity', 'fee', 'format', 'openingAt', 'closingAt'];
const CONSTRAINT_RELEVANT = ['fee', 'format', 'openingAt', 'closingAt'];

function assertOwner(event, user) {
  if (String(event.organizer._id || event.organizer) !== String(user._id)) {
    throw forbidden(
      'Only the organizer who owns this event may edit, publish, or unpublish it. Nothing was changed.'
    );
  }
}

async function findEventByCode(code, session = null) {
  const event = await Event.findOne({ code }).session(session);
  if (!event) throw notFound(`No event exists with code ${code}.`);
  return event;
}

async function populateOrganizer(event) {
  await event.populate({ path: 'organizer', select: 'name email role' });
  return event;
}

async function assertConstraintSatisfied(candidate, session) {
  const others = await Event.find({
    publicationStatus: 'Published',
    format: 'Competition',
    fee: candidate.fee,
    code: { $ne: candidate.code },
  })
    .session(session)
    .lean();
  const result = checkSameFeeCompetitionConstraint(candidate, others);
  if (!result.ok) throw conflict(result.reason);
  return result;
}

/** Create a new Draft event owned by the signed-in organizer. */
async function createEvent(organizer, body) {
  requireObject(body);
  const code = validateEventCode(body.code);
  const fields = validateEventFields(body);
  return mutationMutex.runExclusive(() =>
    runInTransaction(async (session) => {
      const festival = await getFestival(session);
      validateEventWindow(fields, festival);
      const duplicate = await Event.findOne({ code }).select('_id').session(session).lean();
      if (duplicate) {
        throw conflict(`An event with code ${code} already exists. Event codes must be unique.`);
      }
      const event = new Event({
        code,
        ...fields,
        publicationStatus: 'Draft',
        organizer: organizer._id,
      });
      await event.save({ session });
      return { event, festival };
    })
  );
}

/**
 * Edit an event. Only the owner may edit.
 * - Drafts may be fully rescheduled (any field except the immutable code).
 * - Published, before opening: full edit, but a change to capacity/fee/
 *   format/window must keep the opening after the festival clock, and a
 *   time/fee/format change to a competition re-checks the assigned
 *   constraint against the candidate window/fee/format.
 * - Published, at/after opening: only title and description are editable.
 * Any rejection leaves the stored record unchanged.
 */
async function updateEvent(organizer, code, body) {
  requireObject(body);
  return mutationMutex.runExclusive(() =>
    runInTransaction(async (session) => {
      const festival = await getFestival(session);
      const event = await findEventByCode(code, session);
      assertOwner(event, organizer);

      if (body.code !== undefined && body.code !== event.code) {
        throw badRequest('Event code is immutable and cannot be changed.');
      }
      const requestedStatus = body.publicationStatus ?? body.status;
      if (requestedStatus !== undefined && requestedStatus !== event.publicationStatus) {
        throw badRequest('Use Publish or Unpublish to change publication status.');
      }

      const fields = validateEventFields(body, { partial: true });
      if (Object.keys(fields).length === 0) {
        throw badRequest('No editable event fields were provided.');
      }

      const candidate = {
        code: event.code,
        title: event.title,
        description: event.description,
        format: event.format,
        capacity: event.capacity,
        fee: event.fee,
        openingAt: event.openingAt,
        closingAt: event.closingAt,
        publicationStatus: event.publicationStatus,
        ...fields,
      };
      validateEventWindow(candidate, festival);

      const changed = (field) => {
        if (!(field in fields)) return false;
        const before = event[field];
        const after = fields[field];
        if (before instanceof Date && after instanceof Date) {
          return before.getTime() !== after.getTime();
        }
        return before !== after;
      };

      if (event.publicationStatus === 'Published') {
        const restrictedChanged = RESTRICTED_AFTER_OPENING.filter(changed);
        if (festival.clock.getTime() >= event.openingAt.getTime() && restrictedChanged.length > 0) {
          throw conflict(
            'This published event has already opened, so only its title and description can be ' +
              `edited. The following cannot be changed now: ${restrictedChanged.join(', ')}. ` +
              'Nothing was changed.'
          );
        }
        if (
          festival.clock.getTime() < event.openingAt.getTime() &&
          restrictedChanged.length > 0 &&
          candidate.openingAt.getTime() <= festival.clock.getTime()
        ) {
          throw conflict(
            'A published event can only be rescheduled while the festival clock is before its ' +
              `opening time. The new opening must be after the current festival clock ` +
              `(${formatPKT(festival.clock)}). Nothing was changed.`
          );
        }
        if (candidate.format === 'Competition' && CONSTRAINT_RELEVANT.some(changed)) {
          await assertConstraintSatisfied(candidate, session);
        }
      }

      Object.assign(event, fields);
      await event.save({ session });
      return { event, festival };
    })
  );
}

/**
 * Publish a Draft. Owner only, only while clock < opening.
 * First publication permanently locks the festival dates.
 * Competitions must satisfy the same-fee overlap constraint.
 */
async function publishEvent(organizer, code) {
  return mutationMutex.runExclusive(() =>
    runInTransaction(async (session) => {
      const festival = await getFestival(session);
      const event = await findEventByCode(code, session);
      assertOwner(event, organizer);
      if (event.publicationStatus === 'Published') {
        throw conflict(`Event ${code} is already published.`);
      }
      validateEventWindow(event, festival);
      if (festival.clock.getTime() >= event.openingAt.getTime()) {
        throw conflict(
          'An event can only be published while the festival clock is before its opening time. ' +
            `The clock is ${formatPKT(festival.clock)} and this event opens ${formatPKT(event.openingAt)}. ` +
            'Reschedule the draft to a later opening first. Nothing was changed.'
        );
      }
      await assertConstraintSatisfied(
        { ...event.toObject(), publicationStatus: 'Published' },
        session
      );
      event.publicationStatus = 'Published';
      await event.save({ session });
      if (!festival.datesLocked) {
        festival.datesLocked = true;
        await festival.save({ session });
      }
      return { event, festival };
    })
  );
}

/** Unpublish a Published event. Owner only, only while clock < opening. Releases its constraint slot immediately. */
async function unpublishEvent(organizer, code) {
  return mutationMutex.runExclusive(() =>
    runInTransaction(async (session) => {
      const festival = await getFestival(session);
      const event = await findEventByCode(code, session);
      assertOwner(event, organizer);
      if (event.publicationStatus === 'Draft') {
        throw conflict(`Event ${code} is already a draft.`);
      }
      if (festival.clock.getTime() >= event.openingAt.getTime()) {
        throw conflict(
          'An event can only be unpublished while the festival clock is before its opening time. ' +
            `The clock is ${formatPKT(festival.clock)} and this event opened ${formatPKT(event.openingAt)}. ` +
            'Nothing was changed.'
        );
      }
      event.publicationStatus = 'Draft';
      await event.save({ session });
      return { event, festival };
    })
  );
}

/**
 * Event details visibility: published events are public; drafts are visible
 * only to their owner and to admin. Everyone else gets the same 404 as a
 * nonexistent code, so draft existence is not leaked.
 */
async function getEventForViewer(code, user) {
  const festival = await getFestival();
  const event = await Event.findOne({ code });
  if (!event) throw notFound(`No event exists with code ${code}.`);
  if (event.publicationStatus === 'Draft') {
    const isOwner = user && String(event.organizer) === String(user._id);
    const isAdmin = user && user.role === 'admin';
    if (!isOwner && !isAdmin) throw notFound(`No event exists with code ${code}.`);
  }
  await populateOrganizer(event);
  return { event, festival };
}

/** Home data: total published + next 3 closing strictly after the clock. */
async function getHomeData() {
  const festival = await getFestival();
  const published = await Event.find({ publicationStatus: 'Published' }).populate({
    path: 'organizer',
    select: 'name email role',
  });
  const nextEvents = published
    .filter((event) => event.closingAt.getTime() > festival.clock.getTime())
    .sort((a, b) => a.closingAt.getTime() - b.closingAt.getTime() || compareCode(a, b))
    .slice(0, 3);
  return { festival, totalPublishedEvents: published.length, nextEvents };
}

/**
 * Public catalog. Drafts never appear. Title search is a trimmed,
 * case-insensitive substring match. `total` counts all matches before
 * pagination; page size is fixed at 6.
 */
async function listPublicEvents(query = {}) {
  const festival = await getFestival();
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  const format = query.format === undefined || query.format === '' ? 'all' : query.format;
  const state = query.state === undefined || query.state === '' ? 'all' : query.state;
  const sort = query.sort === undefined || query.sort === '' ? 'default' : query.sort;
  const pageRaw = query.page === undefined || query.page === '' ? '1' : String(query.page);

  if (format !== 'all' && !FORMATS.includes(format)) {
    throw badRequest(`Format filter must be one of: all, ${FORMATS.join(', ')}.`);
  }
  if (!['all', 'Upcoming', 'Open', 'Closed'].includes(state)) {
    throw badRequest('State filter must be one of: all, Upcoming, Open, Closed.');
  }
  if (!SORT_OPTIONS.includes(sort)) {
    throw badRequest(`Sort must be one of: ${SORT_OPTIONS.join(', ')}.`);
  }
  if (!/^\d+$/.test(pageRaw) || Number(pageRaw) < 1) {
    throw badRequest('Page must be a positive whole number.');
  }
  const page = Number(pageRaw);

  const filter = { publicationStatus: 'Published' };
  if (search) filter.title = substringRegex(search);
  if (format !== 'all') filter.format = format;

  let events = await Event.find(filter).populate({ path: 'organizer', select: 'name email role' });
  if (state !== 'all') {
    events = events.filter((event) => computeState(event, festival.clock) === state);
  }
  events = sortEvents(events, festival.clock, sort);

  const total = events.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageEvents = events.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return { festival, events: pageEvents, total, page, pageSize: PAGE_SIZE, totalPages };
}

/** Organizer's own events (including drafts), searchable by title or code. */
async function listOwnEvents(organizer, query = {}) {
  const festival = await getFestival();
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  const filter = { organizer: organizer._id };
  if (search) {
    const regex = substringRegex(search);
    filter.$or = [{ title: regex }, { code: regex }];
  }
  const events = await Event.find(filter).populate({ path: 'organizer', select: 'name email role' });
  events.sort((a, b) => a.closingAt.getTime() - b.closingAt.getTime() || compareCode(a, b));
  return { festival, events };
}

module.exports = {
  PAGE_SIZE,
  createEvent,
  updateEvent,
  publishEvent,
  unpublishEvent,
  getEventForViewer,
  getHomeData,
  listPublicEvents,
  listOwnEvents,
  populateOrganizer,
};
