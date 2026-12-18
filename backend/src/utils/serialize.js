'use strict';

const { formatPKT, toPKTDateString, festivalDateStrings } = require('./time');
const { computeState, displayState } = require('../domain/eventState');

function serializeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    university: user.university ?? null,
    division: user.division ?? null,
  };
}

function serializeFestival(festival) {
  return {
    profileId: festival.profileId || 'P32',
    title: festival.title,
    firstDate: toPKTDateString(festival.firstDate),
    festivalDates: festivalDateStrings(festival.firstDate),
    clock: festival.clock.toISOString(),
    clockPKT: formatPKT(festival.clock),
    datesLocked: festival.datesLocked,
    timezone: 'Asia/Pakistan',
  };
}

function serializeEvent(event, festival, registration = null) {
  const organizer = event.organizer;
  const organizerName =
    organizer && typeof organizer === 'object' && 'name' in organizer ? organizer.name : null;
  const organizerId =
    organizer && typeof organizer === 'object' && organizer._id
      ? String(organizer._id)
      : String(organizer);
  const state = displayState(event, festival.clock);
  return {
    code: event.code,
    title: event.title,
    description: event.description,
    format: event.format,
    capacity: event.capacity,
    fee: event.fee,
    feeCurrency: 'PKR',
    openingAt: event.openingAt.toISOString(),
    openingAtPKT: formatPKT(event.openingAt),
    closingAt: event.closingAt.toISOString(),
    closingAtPKT: formatPKT(event.closingAt),
    publicationStatus: event.publicationStatus,
    state,
    registrationState: state,
    isRegistrationOpen: state === 'Open',
    organizer: { id: organizerId, name: organizerName },
    organizerName,
    ...(registration ? {
      occupancy: registration.occupancy, vacancies: registration.vacancies,
      queueSize: registration.queueSize, myStatus: registration.myStatus,
      myEntryId: registration.myEntryId, myTeamId: registration.myTeamId,
      myTeamName: registration.myTeamName, canWithdraw: registration.canWithdraw,
    } : {}),
  };
}

module.exports = { serializeUser, serializeFestival, serializeEvent, computeState };
