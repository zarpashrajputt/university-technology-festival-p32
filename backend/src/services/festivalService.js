'use strict';

const Festival = require('../models/Festival');
const Event = require('../models/Event');
const { ApiError, badRequest, conflict } = require('../utils/errors');
const { nonBlankString, requireObject } = require('../utils/validation');
const { parseFestivalFirstDate, parseMinuteDateTime, formatPKT } = require('../utils/time');
const { mutationMutex } = require('../utils/mutex');
const { runInTransaction } = require('./transaction');

async function getFestival(session = null) {
  const festival = await Festival.findOne({ key: 'main' }).session(session);
  if (!festival) {
    throw new ApiError(
      503,
      'The festival has not been configured yet. Run the seed script or configure it as admin.',
      'FESTIVAL_NOT_CONFIGURED'
    );
  }
  return festival;
}

async function getFestivalOrNull(session = null) {
  return Festival.findOne({ key: 'main' }).session(session);
}

/**
 * Admin configuration of title / first date / clock.
 * - First publication permanently locks the festival dates: a different
 *   first date is then rejected (resubmitting the same date is fine).
 * - A new first date that would leave any existing event closing at or
 *   after 00:00 PKT on that date is rejected, changing nothing.
 * - The clock may stay the same or advance; it may never move backwards.
 */
async function configureFestival(body) {
  requireObject(body);
  return mutationMutex.runExclusive(() =>
    runInTransaction(async (session) => {
      const existing = await getFestivalOrNull(session);
      const has = (key) => Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined;

      if (!existing) {
        const festival = new Festival({
          key: 'main',
          profileId: 'P32',
          title: nonBlankString(body.title, 'Festival title', { maxLength: 300 }),
          firstDate: parseFestivalFirstDate(body.firstDate),
          clock: parseMinuteDateTime(body.clock, 'Festival clock'),
          datesLocked: false,
        });
        await festival.save({ session });
        return festival;
      }

      if (has('title')) {
        existing.title = nonBlankString(body.title, 'Festival title', { maxLength: 300 });
      }

      if (has('firstDate')) {
        const newFirstDate = parseFestivalFirstDate(body.firstDate);
        if (newFirstDate.getTime() !== existing.firstDate.getTime()) {
          if (existing.datesLocked) {
            throw conflict(
              'Festival dates are permanently locked because an event has already been published. ' +
                'The first festival date cannot be changed.'
            );
          }
          const invalidating = await Event.find({
            closingAt: { $gte: newFirstDate },
          })
            .select('code closingAt')
            .session(session)
            .lean();
          if (invalidating.length > 0) {
            const codes = invalidating.slice(0, 5).map((e) => e.code).join(', ');
            throw conflict(
              `That first festival date would invalidate existing event(s) ${codes}: every closing ` +
                'time must be strictly before 00:00 (Asia/Pakistan) on the first festival date. ' +
                'Nothing was changed.'
            );
          }
          existing.firstDate = newFirstDate;
        }
      }

      if (has('clock')) {
        const newClock = parseMinuteDateTime(body.clock, 'Festival clock');
        if (newClock.getTime() < existing.clock.getTime()) {
          throw badRequest(
            `The festival clock can only advance to a strictly later date-time. ` +
              `It is currently ${formatPKT(existing.clock)} and cannot move backwards.`
          );
        }
        existing.clock = newClock;
      }

      await existing.save({ session });
      const { expireClosedRegistrations } = require('./registrationService');
      await expireClosedRegistrations(session, existing.clock);
      return existing;
    })
  );
}

/**
 * Advance Clock: strictly later only. Advancing may cross several event
 * boundaries at once (Upcoming -> Open -> Closed); states are computed
 * from the clock on every read, so all views agree after refresh.
 */
async function advanceClock(body) {
  requireObject(body);
  const newClock = parseMinuteDateTime(body.clock, 'Festival clock');
  return mutationMutex.runExclusive(() =>
    runInTransaction(async (session) => {
      const festival = await getFestival(session);
      if (newClock.getTime() <= festival.clock.getTime()) {
        throw badRequest(
          `Advance Clock requires a strictly later date-time than the current festival clock ` +
            `(${formatPKT(festival.clock)}). Nothing was changed.`
        );
      }
      festival.clock = newClock;
      await festival.save({ session });
      // Task 2: every closing time crossed expires waiting entries and
      // outstanding invitations and unlocks waiting teams.
      const { expireClosedRegistrations } = require('./registrationService');
      await expireClosedRegistrations(session, newClock);
      return festival;
    })
  );
}

module.exports = { getFestival, getFestivalOrNull, configureFestival, advanceClock };
