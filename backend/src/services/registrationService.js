'use strict';
/**
 * Task 2 registration / waiting-list service.
 * All times are the stored festival clock. Every mutation runs under the
 * shared mutation mutex + a MongoDB transaction (standalone fallback keeps
 * mutex atomicity in-process). Unique partial indexes backstop duplicates.
 */
const mongoose = require('mongoose');
const Festival = require('../models/Festival');
const Event = require('../models/Event');
const User = require('../models/User');
const Entry = require('../models/Entry');
const Team = require('../models/Team');
const Invitation = require('../models/Invitation');
const Notification = require('../models/Notification');
const Counter = require('../models/Counter');
const { ApiError, badRequest, conflict, forbidden, notFound } = require('../utils/errors');
const { nonBlankString, normalizeEmail, requireObject } = require('../utils/validation');
const { formatPKT } = require('../utils/time');
const { computeState } = require('../domain/eventState');
const { CONFIRMATION_LIMIT, sortWaiting, blockingMembers, isEligible } = require('../domain/registration');
const { mutationMutex } = require('../utils/mutex');
const { runInTransaction } = require('./transaction');

const ACTIVE = ['confirmed', 'waiting'];
const opts = (session) => (session ? { session } : {});
const sid = (v) => String(v && v._id ? v._id : v);

async function getFestivalDoc(session) {
  const festival = await Festival.findOne({ key: 'main' }).session(session || null);
  if (!festival) throw new ApiError(503, 'The festival has not been configured yet.', 'FESTIVAL_NOT_CONFIGURED');
  return festival;
}
function mutate(work) {
  return mutationMutex.runExclusive(async () => {
    try {
      return await runInTransaction(work);
    } catch (err) {
      if (err && err.code === 11000) {
        throw conflict('That action conflicts with an existing active entry, team membership, or pending invitation. Nothing was changed.');
      }
      throw err;
    }
  });
}
async function notify(session, clock, recipientIds, { eventCode, action, team = null, entry = null, refLabel = null, message }) {
  const unique = [...new Set(recipientIds.map(sid))];
  if (!unique.length) return;
  await Notification.insertMany(unique.map((recipient) => ({
    recipient, createdAt: clock, eventCode, action, team, entry, refLabel, message, read: false,
  })), opts(session));
}
async function confirmedCounts(session, memberIds = null) {
  const filter = { status: 'confirmed' };
  if (memberIds) filter.memberIds = { $in: memberIds };
  const entries = await Entry.find(filter).select('memberIds').session(session || null).lean();
  const counts = new Map();
  for (const e of entries) for (const m of e.memberIds) counts.set(sid(m), (counts.get(sid(m)) || 0) + 1);
  return counts;
}
async function occupancy(session, eventId) {
  return Entry.countDocuments({ event: eventId, status: 'confirmed' }).session(session || null);
}
function assertOpen(event, festival) {
  if (event.publicationStatus !== 'Published' || computeState(event, festival.clock) !== 'Open') {
    throw conflict(`Registration for ${event.code} is not open at the festival clock (${formatPKT(festival.clock)}). Nothing was changed.`);
  }
}
async function findEvent(code, session) {
  const event = await Event.findOne({ code: String(code || '').toUpperCase() }).session(session || null);
  if (!event) throw notFound(`No event exists with code ${code}.`);
  return event;
}
function snapshot(users) {
  return users.map((u) => ({ user: u._id, name: u.name, email: u.email, division: u.division }));
}

/* ---------- serialization ---------- */
function serializeEntry(entry, counts = null) {
  const blocked = entry.status === 'waiting' && counts ? blockingMembers(entry, counts) : [];
  return {
    id: sid(entry._id), eventCode: entry.eventCode, type: entry.type,
    teamId: entry.team ? sid(entry.team) : null, teamName: entry.teamName,
    captainId: sid(entry.captain),
    roster: entry.rosterSnapshot.map((m) => ({ id: sid(m.user), name: m.name, email: m.email, division: m.division })),
    division: entry.division, submittedAt: entry.submittedAt.toISOString(), submittedAtPKT: formatPKT(entry.submittedAt),
    requestSeq: entry.requestSeq,
    confirmedAt: entry.confirmedAt ? entry.confirmedAt.toISOString() : null,
    confirmedAtPKT: entry.confirmedAt ? formatPKT(entry.confirmedAt) : null,
    status: entry.status,
    statusLabel: entry.status[0].toUpperCase() + entry.status.slice(1),
    withdrawalReason: entry.withdrawalReason, withdrawnBy: entry.withdrawnBy ? sid(entry.withdrawnBy) : null,
    blocked: blocked.length > 0,
    blockingMembers: blocked.map((m) => ({ id: sid(m.user), name: m.name, email: m.email })),
  };
}
function serializeTeam(team, { users = new Map(), invitations = [], entry = null } = {}) {
  const person = (id) => {
    const u = users.get(sid(id));
    return u ? { id: sid(u._id), name: u.name, email: u.email, division: u.division }
      : { id: sid(id), name: null, email: null, division: null };
  };
  return {
    id: sid(team._id), name: team.name, eventCode: team.eventCode,
    captain: person(team.captain), captainId: sid(team.captain),
    members: team.members.map(person), memberCount: team.members.length,
    locked: team.locked,
    registrationStatus: entry ? entry.status : 'not-entered',
    entryId: entry ? sid(entry._id) : null,
    pendingInvitations: invitations.filter((i) => i.outcome === 'pending').map((i) => serializeInvitation(i, users)),
    createdAtPKT: formatPKT(team.createdAt),
  };
}
function serializeInvitation(inv, users = new Map()) {
  const person = (id) => {
    const u = users.get(sid(id));
    return u ? { id: sid(u._id), name: u.name, email: u.email } : { id: sid(id), name: null, email: null };
  };
  return {
    id: sid(inv._id), eventCode: inv.eventCode, teamId: sid(inv.team), teamName: inv.teamName,
    sender: person(inv.sender), recipient: person(inv.recipient),
    createdAt: inv.createdAt.toISOString(), createdAtPKT: formatPKT(inv.createdAt),
    outcome: inv.outcome, resolvedAtPKT: inv.resolvedAt ? formatPKT(inv.resolvedAt) : null,
  };
}
function serializeNotification(n) {
  return {
    id: sid(n._id), createdAt: n.createdAt.toISOString(), createdAtPKT: formatPKT(n.createdAt),
    eventCode: n.eventCode, action: n.action, refLabel: n.refLabel, message: n.message,
    entryId: n.entry ? sid(n.entry) : null, teamId: n.team ? sid(n.team) : null,
    read: n.read, readAtPKT: n.readAt ? formatPKT(n.readAt) : null,
  };
}
async function usersMap(session, ids) {
  const unique = [...new Set(ids.map(sid))];
  const users = await User.find({ _id: { $in: unique } }).select('name email division role').session(session || null).lean();
  return new Map(users.map((u) => [sid(u._id), u]));
}

/** Vacancies/queue/my-status for a list of events (public + participant). */
async function registrationSummaries(events, user) {
  const ids = events.map((e) => e._id);
  const entries = await Entry.find({ event: { $in: ids }, status: { $in: ACTIVE } }).lean();
  const teams = user && user.role === 'participant'
    ? await Team.find({ event: { $in: ids }, members: user._id }).lean() : [];
  const map = new Map();
  for (const event of events) {
    const own = entries.filter((e) => sid(e.event) === sid(event._id));
    const confirmed = own.filter((e) => e.status === 'confirmed').length;
    const waiting = own.filter((e) => e.status === 'waiting').length;
    const myEntry = user ? own.find((e) => e.memberIds.map(sid).includes(sid(user._id))) : null;
    const myTeam = teams.find((t) => sid(t.event) === sid(event._id));
    map.set(sid(event._id), {
      occupancy: confirmed, vacancies: Math.max(0, event.capacity - confirmed), queueSize: waiting,
      // Participants see a status for every event (Open, Closed and Upcoming):
      // their entry status, team-formed, or explicitly "Not entered".
      myStatus: myEntry ? myEntry.status
        : (myTeam ? 'team-formed' : (user && user.role === 'participant' ? 'Not entered' : null)),
      myEntryId: myEntry ? sid(myEntry._id) : null,
      myTeamId: myTeam ? sid(myTeam._id) : null,
      myTeamName: myTeam ? myTeam.name : null,
      canWithdraw: Boolean(myEntry && user && sid(myEntry.captain) === sid(user._id)),
    });
  }
  return map;
}

/* ---------- promotion / settling ---------- */
async function promoteEligible(session, festival, event) {
  const promoted = [];
  while ((await occupancy(session, event._id)) < event.capacity) {
    const waiting = sortWaiting(await Entry.find({ event: event._id, status: 'waiting' }).session(session || null));
    if (!waiting.length) break;
    const counts = await confirmedCounts(session);
    const next = waiting.find((e) => isEligible(e, counts));
    if (!next) break; // all blocked: keep positions, place stays vacant
    next.status = 'confirmed';
    next.confirmedAt = festival.clock;
    await next.save(opts(session));
    await notify(session, festival.clock, next.memberIds, {
      eventCode: event.code, action: 'promotion', team: next.team, entry: next._id,
      refLabel: next.teamName || event.code,
      message: `Your entry for ${event.code} has been promoted from the waiting list and is now confirmed.`,
    });
    promoted.push(next);
  }
  return promoted;
}
/** Settle all open events: smallest capacity first, ties by event code text. */
async function settleAll(session, festival) {
  const events = await Event.find({ publicationStatus: 'Published' }).session(session || null);
  const open = events
    .filter((e) => computeState(e, festival.clock) === 'Open')
    .sort((a, b) => a.capacity - b.capacity || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  const promoted = [];
  for (const event of open) promoted.push(...await promoteEligible(session, festival, event));
  return promoted;
}

/* ---------- entry submission ---------- */
async function createEntry(session, festival, event, { type, captain, members, team = null }) {
  const memberIds = members.map((m) => m._id);
  const duplicate = await Entry.findOne({
    event: event._id, status: { $in: ACTIVE }, memberIds: { $in: memberIds },
  }).session(session || null).lean();
  if (duplicate) {
    throw conflict(`A member is already in an active entry for ${event.code}. Duplicate submissions never create a second active entry. Nothing was changed.`);
  }
  // Eligible waiting entries precede new applicants in this event.
  await promoteEligible(session, festival, event);
  const occ = await occupancy(session, event._id);
  const counts = await confirmedCounts(session, memberIds);
  const blocked = members.filter((m) => (counts.get(sid(m._id)) || 0) >= CONFIRMATION_LIMIT);
  let status;
  if (occ < event.capacity) {
    if (blocked.length) {
      throw conflict(`Request declined: ${blocked.map((m) => m.name).join(', ')} already holds ${CONFIRMATION_LIMIT} confirmed entries, the maximum. A place is available, so the entry cannot be confirmed or wait-listed now. Nothing was changed.`);
    }
    status = 'confirmed';
  } else {
    status = 'waiting'; // full event: waiting allowed even at the limit
  }
  const counter = await Counter.findOneAndUpdate(
    { key: 'requestSeq' }, { $inc: { seq: 1 } }, { upsert: true, new: true, ...opts(session) }
  );
  const entry = await Entry.create([{
    event: event._id, eventCode: event.code, type,
    entrant: type === 'workshop' ? captain._id : null,
    team: team ? team._id : null, teamName: team ? team.name : null,
    captain: captain._id, rosterSnapshot: snapshot(members), memberIds,
    division: captain.division, submittedAt: festival.clock, requestSeq: counter.seq,
    confirmedAt: status === 'confirmed' ? festival.clock : null, status,
  }], opts(session)).then((r) => r[0]);
  if (team) {
    team.locked = true; team.updatedAt = festival.clock;
    await team.save(opts(session));
    await Invitation.updateMany(
      { team: team._id, outcome: 'pending' },
      { $set: { outcome: 'expired', resolvedAt: festival.clock } }, opts(session)
    );
  }
  await notify(session, festival.clock, memberIds, {
    eventCode: event.code, action: status === 'confirmed' ? 'confirmed' : 'waiting',
    team: team ? team._id : null, entry: entry._id, refLabel: team ? team.name : event.code,
    message: status === 'confirmed'
      ? `Your entry for ${event.code} is confirmed.`
      : `Your entry for ${event.code} is on the waiting list.`,
  });
  return entry;
}

async function requestWorkshopPlace(participant, code) {
  return mutate(async (session) => {
    const festival = await getFestivalDoc(session);
    const event = await findEvent(code, session);
    if (event.format !== 'Workshop') throw badRequest(`${event.code} is a Competition; form a team and have its captain submit the entry. Nothing was changed.`);
    assertOpen(event, festival);
    const entry = await createEntry(session, festival, event, { type: 'workshop', captain: participant, members: [participant] });
    return { entry: serializeEntry(entry), festival };
  });
}

/* ---------- teams & invitations ---------- */
async function teamContext(session, team) {
  const invitations = await Invitation.find({ team: team._id }).sort({ createdAt: 1 }).session(session || null).lean();
  const entry = await Entry.findOne({ team: team._id, status: { $in: ACTIVE } }).session(session || null).lean();
  const ids = [...team.members, team.captain, ...invitations.flatMap((i) => [i.sender, i.recipient])];
  const users = await usersMap(session, ids);
  return serializeTeam(team, { users, invitations, entry });
}
async function assertTeamMutable(session, festival, team) {
  const event = await Event.findById(team.event).session(session || null);
  assertOpen(event, festival);
  if (team.locked) throw conflict('This team roster is locked because its entry is confirmed or waiting. Nothing was changed.');
  return event;
}
async function expireOtherInvitations(session, festival, userId, eventId, exceptTeamId = null) {
  const filter = { recipient: userId, event: eventId, outcome: 'pending' };
  if (exceptTeamId) filter.team = { $ne: exceptTeamId };
  await Invitation.updateMany(filter, { $set: { outcome: 'expired', resolvedAt: festival.clock } }, opts(session));
}

async function formTeam(participant, body) {
  requireObject(body);
  const name = nonBlankString(body.name, 'Team name', { maxLength: 100 });
  const code = nonBlankString(body.eventCode || body.code, 'Competition code', { maxLength: 50 });
  return mutate(async (session) => {
    const festival = await getFestivalDoc(session);
    const event = await findEvent(code, session);
    if (event.format !== 'Competition') throw badRequest(`${event.code} is a Workshop; workshops are entered individually. Nothing was changed.`);
    assertOpen(event, festival);
    const existing = await Team.findOne({ event: event._id, members: participant._id }).session(session || null).lean();
    if (existing) throw conflict(`You already belong to team "${existing.name}" for ${event.code}; a person may be in only one team per competition. Nothing was changed.`);
    const team = await Team.create([{
      name, event: event._id, eventCode: event.code, captain: participant._id,
      members: [participant._id], locked: false, createdAt: festival.clock, updatedAt: festival.clock,
    }], opts(session)).then((r) => r[0]);
    await expireOtherInvitations(session, festival, participant._id, event._id, team._id);
    return { team: await teamContext(session, team) };
  });
}

async function listMyTeams(participant) {
  const teams = await Team.find({ members: participant._id }).sort({ eventCode: 1 });
  const out = [];
  for (const team of teams) out.push(await teamContext(null, team));
  const festival = await getFestivalDoc(null);
  return { teams: out, festival };
}

async function findTeam(id, session) {
  if (!mongoose.isValidObjectId(id)) throw notFound('No team exists with that ID.');
  const team = await Team.findById(id).session(session || null);
  if (!team) throw notFound('No team exists with that ID.');
  return team;
}
function assertCaptain(team, user) {
  if (sid(team.captain) !== sid(user._id)) throw forbidden('Only the team captain may do this. Nothing was changed.');
}

async function invite(participant, teamId, body) {
  requireObject(body);
  const email = normalizeEmail(body.email, 'Invitee email');
  return mutate(async (session) => {
    const festival = await getFestivalDoc(session);
    const team = await findTeam(teamId, session);
    assertCaptain(team, participant);
    const event = await assertTeamMutable(session, festival, team);
    if (team.members.length >= 5) throw conflict('This team already has 5 accepted members, the maximum. Nothing was changed.');
    const recipient = await User.findOne({ email }).session(session || null);
    if (!recipient || recipient.role !== 'participant') throw notFound('No registered participant exists with that email. Nothing was changed.');
    if (team.members.map(sid).includes(sid(recipient._id))) throw conflict('That participant is already a member of this team. Nothing was changed.');
    const otherTeam = await Team.findOne({ event: event._id, members: recipient._id }).session(session || null).lean();
    if (otherTeam) throw conflict(`That participant already belongs to a team for ${event.code}. Nothing was changed.`);
    const pending = await Invitation.findOne({ team: team._id, recipient: recipient._id, outcome: 'pending' }).session(session || null).lean();
    if (pending) throw conflict('This team already has an outstanding invitation for that participant. Nothing was changed.');
    const invitation = await Invitation.create([{
      event: event._id, eventCode: event.code, team: team._id, teamName: team.name,
      sender: participant._id, recipient: recipient._id, createdAt: festival.clock, outcome: 'pending',
    }], opts(session)).then((r) => r[0]);
    await notify(session, festival.clock, [recipient._id], {
      eventCode: event.code, action: 'invitation', team: team._id, refLabel: team.name,
      message: `You have been invited to join team "${team.name}" for ${event.code}.`,
    });
    const users = await usersMap(session, [participant._id, recipient._id]);
    return { invitation: serializeInvitation(invitation, users), team: await teamContext(session, team) };
  });
}

async function findInvitation(id, session) {
  if (!mongoose.isValidObjectId(id)) throw notFound('No invitation exists with that ID.');
  const inv = await Invitation.findById(id).session(session || null);
  if (!inv) throw notFound('No invitation exists with that ID.');
  return inv;
}
async function revokeInvitation(participant, invitationId) {
  return mutate(async (session) => {
    const festival = await getFestivalDoc(session);
    const inv = await findInvitation(invitationId, session);
    const team = await findTeam(inv.team, session);
    assertCaptain(team, participant);
    if (inv.outcome !== 'pending') throw conflict(`This invitation is already ${inv.outcome} and cannot be revoked. Nothing was changed.`);
    await assertTeamMutable(session, festival, team);
    inv.outcome = 'revoked'; inv.resolvedAt = festival.clock;
    await inv.save(opts(session));
    await notify(session, festival.clock, [inv.recipient], {
      eventCode: inv.eventCode, action: 'invitation-revoked', team: team._id, refLabel: team.name,
      message: `Your invitation to join team "${team.name}" for ${inv.eventCode} has been revoked.`,
    });
    return { team: await teamContext(session, team) };
  });
}
async function respondInvitation(participant, invitationId, accept) {
  return mutate(async (session) => {
    const festival = await getFestivalDoc(session);
    const inv = await findInvitation(invitationId, session);
    if (sid(inv.recipient) !== sid(participant._id)) throw forbidden('Only the invitation recipient may accept or decline it. Nothing was changed.');
    if (inv.outcome !== 'pending') throw conflict(`This invitation is already ${inv.outcome}. Nothing was changed.`);
    const team = await findTeam(inv.team, session);
    if (accept) {
      const event = await assertTeamMutable(session, festival, team);
      if (team.members.length >= 5) throw conflict('This team already has 5 accepted members, the maximum. Nothing was changed.');
      const otherTeam = await Team.findOne({ event: event._id, members: participant._id }).session(session || null).lean();
      if (otherTeam) throw conflict(`You already belong to a team for ${event.code}. Nothing was changed.`);
      team.members.push(participant._id); team.updatedAt = festival.clock;
      await team.save(opts(session));
      inv.outcome = 'accepted'; inv.resolvedAt = festival.clock;
      await inv.save(opts(session));
      await expireOtherInvitations(session, festival, participant._id, event._id, team._id);
      await notify(session, festival.clock, [team.captain], {
        eventCode: inv.eventCode, action: 'invitation-accepted', team: team._id, refLabel: team.name,
        message: `${participant.name} accepted the invitation to join team "${team.name}" for ${inv.eventCode}.`,
      });
    } else {
      inv.outcome = 'declined'; inv.resolvedAt = festival.clock;
      await inv.save(opts(session));
      await notify(session, festival.clock, [team.captain], {
        eventCode: inv.eventCode, action: 'invitation-declined', team: team._id, refLabel: team.name,
        message: `${participant.name} declined the invitation to join team "${team.name}" for ${inv.eventCode}.`,
      });
    }
    return { team: await teamContext(session, team) };
  });
}
async function listInvitations(participant) {
  const [received, sent] = await Promise.all([
    Invitation.find({ recipient: participant._id }).sort({ createdAt: -1, _id: -1 }).lean(),
    Invitation.find({ sender: participant._id }).sort({ createdAt: -1, _id: -1 }).lean(),
  ]);
  const users = await usersMap(null, [...received, ...sent].flatMap((i) => [i.sender, i.recipient]));
  const festival = await getFestivalDoc(null);
  return {
    received: received.map((i) => serializeInvitation(i, users)),
    sent: sent.map((i) => serializeInvitation(i, users)),
    festival,
  };
}
async function leaveTeam(participant, teamId) {
  return mutate(async (session) => {
    const festival = await getFestivalDoc(session);
    const team = await findTeam(teamId, session);
    if (!team.members.map(sid).includes(sid(participant._id))) throw forbidden('You are not a member of this team. Nothing was changed.');
    await assertTeamMutable(session, festival, team);
    if (sid(team.captain) === sid(participant._id)) {
      throw conflict('The captain must transfer leadership to another accepted member before leaving. Nothing was changed.');
    }
    team.members = team.members.filter((m) => sid(m) !== sid(participant._id));
    team.updatedAt = festival.clock;
    await team.save(opts(session));
    return { team: await teamContext(session, team) };
  });
}
async function transferCaptain(participant, teamId, body) {
  requireObject(body);
  return mutate(async (session) => {
    const festival = await getFestivalDoc(session);
    const team = await findTeam(teamId, session);
    assertCaptain(team, participant);
    await assertTeamMutable(session, festival, team);
    let targetId = body.memberId;
    if (!targetId && body.email) {
      const target = await User.findOne({ email: normalizeEmail(body.email) }).session(session || null).lean();
      if (!target) throw notFound('No registered participant exists with that email. Nothing was changed.');
      targetId = target._id;
    }
    if (!targetId || !team.members.map(sid).includes(sid(targetId))) {
      throw badRequest('Leadership can only be transferred to another accepted member of this team. Nothing was changed.');
    }
    if (sid(targetId) === sid(participant._id)) throw badRequest('You are already the captain. Nothing was changed.');
    team.captain = targetId; team.updatedAt = festival.clock;
    await team.save(opts(session));
    return { team: await teamContext(session, team) };
  });
}
async function submitTeamEntry(participant, teamId) {
  return mutate(async (session) => {
    const festival = await getFestivalDoc(session);
    const team = await findTeam(teamId, session);
    assertCaptain(team, participant);
    const event = await assertTeamMutable(session, festival, team);
    if (team.members.length < 3 || team.members.length > 5) {
      throw conflict(`A competition entry needs 3 to 5 accepted members including the captain; this team has ${team.members.length}. Nothing was changed.`);
    }
    const members = await User.find({ _id: { $in: team.members } }).session(session || null);
    const byId = new Map(members.map((m) => [sid(m._id), m]));
    const ordered = team.members.map((id) => byId.get(sid(id)));
    if (ordered.some((m) => !m || m.role !== 'participant' || !m.division)) {
      throw conflict('Every team member must be a registered participant with a division. Nothing was changed.');
    }
    const captain = byId.get(sid(team.captain));
    const entry = await createEntry(session, festival, event, { type: 'team', captain, members: ordered, team });
    return { entry: serializeEntry(entry), team: await teamContext(session, team) };
  });
}

/* ---------- withdrawal ---------- */
async function withdrawEntry(actor, entryId, body = {}) {
  return mutate(async (session) => {
    const festival = await getFestivalDoc(session);
    if (!mongoose.isValidObjectId(entryId)) throw notFound('No entry exists with that ID.');
    const entry = await Entry.findById(entryId).session(session || null);
    if (!entry) throw notFound('No entry exists with that ID.');
    const event = await Event.findById(entry.event).session(session || null);
    const isOwner = actor.role === 'organizer' && event && sid(event.organizer) === sid(actor._id);
    const isEntrantOrCaptain = actor.role === 'participant' && sid(entry.captain) === sid(actor._id);
    if (!isOwner && !isEntrantOrCaptain) {
      throw forbidden('Only the workshop entrant, the team captain, or the event owner may withdraw this entry. Nothing was changed.');
    }
    if (!ACTIVE.includes(entry.status)) {
      throw conflict(`This entry is already ${entry.status}; repeating a withdrawal has no further effect. Nothing was changed.`);
    }
    if (festival.clock.getTime() >= event.closingAt.getTime()) {
      throw conflict(`Registration for ${event.code} has closed, so this entry can no longer be withdrawn. Nothing was changed.`);
    }
    let reason = null;
    if (body && body.reason !== undefined && body.reason !== null && String(body.reason).trim() !== '') {
      reason = nonBlankString(body.reason, 'Withdrawal reason', { maxLength: 500 });
    }
    if (isOwner && !reason) throw badRequest('The event owner must give a reason to withdraw an entry. Nothing was changed.');
    const wasConfirmed = entry.status === 'confirmed';
    entry.status = 'withdrawn'; entry.withdrawalReason = reason;
    entry.withdrawnBy = actor._id; entry.withdrawnAt = festival.clock;
    await entry.save(opts(session));
    if (entry.team) {
      await Team.updateOne({ _id: entry.team }, { $set: { locked: false, updatedAt: festival.clock } }, opts(session));
    }
    await notify(session, festival.clock, entry.memberIds, {
      eventCode: entry.eventCode, action: 'withdrawal', team: entry.team, entry: entry._id,
      refLabel: entry.teamName || entry.eventCode,
      message: `The entry for ${entry.eventCode} has been withdrawn${reason ? `. Reason: ${reason}` : ''}.`,
    });
    const promoted = await settleAll(session, festival);
    return {
      entry: serializeEntry(entry), wasConfirmed,
      promoted: promoted.map((p) => serializeEntry(p)),
    };
  });
}

/* ---------- history / notifications / organizer ---------- */
async function myEntries(participant) {
  const entries = await Entry.find({ memberIds: participant._id }).sort({ submittedAt: -1, requestSeq: -1 }).lean();
  const counts = await confirmedCounts(null);
  const confirmed = counts.get(sid(participant._id)) || 0;
  const festival = await getFestivalDoc(null);
  return {
    entries: entries.map((e) => serializeEntry(e, counts)),
    confirmedCount: confirmed, remainingAllowance: Math.max(0, CONFIRMATION_LIMIT - confirmed),
    limit: CONFIRMATION_LIMIT, festival,
  };
}
async function listNotifications(user) {
  const notifications = await Notification.find({ recipient: user._id }).sort({ createdAt: -1, _id: -1 }).lean();
  return {
    notifications: notifications.map(serializeNotification),
    unreadCount: notifications.filter((n) => !n.read).length,
  };
}
async function unreadCount(user) {
  return Notification.countDocuments({ recipient: user._id, read: false });
}
async function markNotificationRead(user, id) {
  return mutate(async (session) => {
    const festival = await getFestivalDoc(session);
    if (!mongoose.isValidObjectId(id)) throw notFound('No notification exists with that ID.');
    const n = await Notification.findOne({ _id: id, recipient: user._id }).session(session || null);
    if (!n) throw notFound('No notification exists with that ID.');
    if (!n.read) { n.read = true; n.readAt = festival.clock; await n.save(opts(session)); }
    return { notification: serializeNotification(n), unreadCount: await Notification.countDocuments({ recipient: user._id, read: false }).session(session || null) };
  });
}
async function markAllNotificationsRead(user) {
  return mutate(async (session) => {
    const festival = await getFestivalDoc(session);
    await Notification.updateMany(
      { recipient: user._id, read: false }, { $set: { read: true, readAt: festival.clock } }, opts(session)
    );
    return { unreadCount: 0 };
  });
}
async function organizerEventEntries(organizer, code) {
  const festival = await getFestivalDoc(null);
  const event = await findEvent(code, null);
  if (sid(event.organizer) !== sid(organizer._id)) {
    throw forbidden('Organizers may inspect only their own events. Nothing was shown.');
  }
  const entries = await Entry.find({ event: event._id }).lean();
  const counts = await confirmedCounts(null);
  const confirmed = entries.filter((e) => e.status === 'confirmed')
    .sort((a, b) => a.requestSeq - b.requestSeq);
  const waiting = sortWaiting(entries.filter((e) => e.status === 'waiting'));
  const other = entries.filter((e) => !ACTIVE.includes(e.status))
    .sort((a, b) => b.requestSeq - a.requestSeq);
  return {
    festival, event,
    capacity: event.capacity, occupancy: confirmed.length,
    vacancies: Math.max(0, event.capacity - confirmed.length), queueSize: waiting.length,
    confirmed: confirmed.map((e) => serializeEntry(e, counts)),
    waiting: waiting.map((e, i) => ({ ...serializeEntry(e, counts), queuePosition: i + 1 })),
    history: other.map((e) => serializeEntry(e, counts)),
  };
}

/* ---------- clock expiry (called inside festival transaction) ---------- */
async function expireClosedRegistrations(session, newClock) {
  const events = await Event.find({ publicationStatus: 'Published', closingAt: { $lte: newClock } }).session(session || null);
  let expiredEntries = 0; let expiredInvitations = 0;
  for (const event of events) {
    const waiting = await Entry.find({ event: event._id, status: 'waiting' }).session(session || null);
    for (const entry of waiting) {
      entry.status = 'expired';
      await entry.save(opts(session));
      if (entry.team) await Team.updateOne({ _id: entry.team }, { $set: { locked: false, updatedAt: event.closingAt } }, opts(session));
      await notify(session, event.closingAt, entry.memberIds, {
        eventCode: event.code, action: 'waiting-expired', team: entry.team, entry: entry._id,
        refLabel: entry.teamName || event.code,
        message: `Your waiting-list entry for ${event.code} expired when registration closed.`,
      });
      expiredEntries += 1;
    }
    const result = await Invitation.updateMany(
      { event: event._id, outcome: 'pending' },
      { $set: { outcome: 'expired', resolvedAt: event.closingAt } }, opts(session)
    );
    expiredInvitations += result.modifiedCount || 0;
  }
  return { expiredEntries, expiredInvitations };
}

module.exports = {
  CONFIRMATION_LIMIT, serializeEntry, serializeTeam, serializeInvitation, serializeNotification,
  registrationSummaries, requestWorkshopPlace, formTeam, listMyTeams, invite, revokeInvitation,
  respondInvitation, listInvitations, leaveTeam, transferCaptain, submitTeamEntry,
  withdrawEntry, myEntries, listNotifications, unreadCount, markNotificationRead,
  markAllNotificationsRead, organizerEventEntries, expireClosedRegistrations, settleAll,
};
