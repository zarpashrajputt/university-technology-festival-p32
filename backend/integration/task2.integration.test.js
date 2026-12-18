'use strict';
/** Task 2 end-to-end API tests on an in-memory replica set. */
const crypto = require('crypto');
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
const TEST_PASSWORD = crypto.randomBytes(12).toString('hex');
process.env.CLIENT_ORIGIN = 'http://localhost:5173';

const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const app = require('../src/app');
const User = require('../src/models/User');
const Festival = require('../src/models/Festival');
const Event = require('../src/models/Event');
const Entry = require('../src/models/Entry');
const Team = require('../src/models/Team');
const Invitation = require('../src/models/Invitation');
const Notification = require('../src/models/Notification');
const Counter = require('../src/models/Counter');
const { parseFestivalFirstDate, parseMinuteDateTime } = require('../src/utils/time');

let replSet; let server; let base; let org1; let org2; let admin;
const cookies = {};
async function req(method, path, { cookie, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => ({})), setCookie: res.headers.get('set-cookie') };
}
async function login(email) {
  const r = await req('POST', '/api/auth/login', { body: { email, password: TEST_PASSWORD } });
  assert.equal(r.status, 200, `login ${email} ${JSON.stringify(r.json)}`);
  cookies[email] = r.setCookie.split(';')[0];
  return cookies[email];
}
let userSeq = 0;
async function makeParticipant(division) {
  userSeq += 1;
  const email = `p${userSeq}@test.edu`;
  const hash = await bcrypt.hash(TEST_PASSWORD, 4);
  const user = await User.create({ name: `Participant ${userSeq}`, email, passwordHash: hash, role: 'participant', university: 'Test University', division });
  await login(email);
  return { user, email, cookie: cookies[email] };
}
async function makeEvent(code, { format = 'Workshop', capacity = 1, owner, closing = '2027-01-12T12:00', fee = 100 } = {}) {
  return Event.create({
    code, title: `Event ${code}`, description: `Desc ${code}`, format, capacity, fee,
    openingAt: parseMinuteDateTime('2027-01-04T12:00', 'open'),
    closingAt: parseMinuteDateTime(closing, 'close'),
    publicationStatus: 'Published', organizer: owner._id,
  });
}
const enter = (p, code) => req('POST', `/api/participant/events/${code}/entry`, { cookie: p.cookie });

test.before(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, oplogSize: 20 }, instanceOpts: [{ args: ['--wiredTigerCacheSizeGB', '0.25'] }] });
  await mongoose.connect(replSet.getUri());
  await Promise.all([User.init(), Festival.init(), Event.init(), Entry.init(), Team.init(), Invitation.init(), Notification.init(), Counter.init()]);
  await Festival.create({ key: 'main', profileId: 'P32', title: 'University Technology Festival', firstDate: parseFestivalFirstDate('2027-01-20'), clock: parseMinuteDateTime('2027-01-05T12:00', 'clock'), datesLocked: true });
  const hash = await bcrypt.hash(TEST_PASSWORD, 4);
  [admin, org1, org2] = await User.create([
    { name: 'Admin', email: 'admin@test.edu', passwordHash: hash, role: 'admin' },
    { name: 'Org One', email: 'org1@test.edu', passwordHash: hash, role: 'organizer' },
    { name: 'Org Two', email: 'org2@test.edu', passwordHash: hash, role: 'organizer' },
  ]);
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  await login('admin@test.edu'); await login('org1@test.edu'); await login('org2@test.edu');
});
test.after(async () => {
  if (server) await new Promise((r) => server.close(r));
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

test('workshop: confirm, waiting priority A>C>B, duplicate rejected, promotion keeps ID', async () => {
  await makeEvent('W1', { owner: org1 });
  const first = await makeParticipant('B');
  const bWait = await makeParticipant('B');
  const cWait = await makeParticipant('C');
  const aWait = await makeParticipant('A');
  const r1 = await enter(first, 'W1'); assert.equal(r1.json.entry.status, 'confirmed');
  assert.equal((await enter(bWait, 'W1')).json.entry.status, 'waiting');
  assert.equal((await enter(cWait, 'W1')).json.entry.status, 'waiting');
  const aEntry = (await enter(aWait, 'W1')).json.entry;
  assert.equal(aEntry.status, 'waiting');
  assert.equal((await enter(aWait, 'W1')).status, 409, 'duplicate active entry rejected');
  const view = await req('GET', '/api/organizer/events/W1/entries', { cookie: cookies['org1@test.edu'] });
  assert.equal(view.json.occupancy, 1); assert.equal(view.json.vacancies, 0); assert.equal(view.json.queueSize, 3);
  assert.deepEqual(view.json.waiting.map((e) => e.division), ['A', 'C', 'B']);
  assert.equal((await req('GET', '/api/organizer/events/W1/entries', { cookie: cookies['org2@test.edu'] })).status, 403);
  const pub = await req('GET', '/api/events/W1', { cookie: aWait.cookie });
  assert.equal(pub.json.event.vacancies, 0); assert.equal(pub.json.event.queueSize, 3); assert.equal(pub.json.event.myStatus, 'waiting');
  const notesBefore = await Notification.countDocuments({ recipient: first.user._id });
  const wd = await req('POST', `/api/participant/entries/${r1.json.entry.id}/withdraw`, { cookie: first.cookie, body: {} });
  assert.equal(wd.status, 200); assert.equal(wd.json.promoted.length, 1);
  assert.equal(wd.json.promoted[0].id, aEntry.id, 'promotion keeps original ID');
  assert.equal(wd.json.promoted[0].submittedAt, aEntry.submittedAt);
  assert.ok(wd.json.promoted[0].confirmedAt);
  const repeat = await req('POST', `/api/participant/entries/${r1.json.entry.id}/withdraw`, { cookie: first.cookie, body: {} });
  assert.equal(repeat.status, 409);
  assert.equal(await Notification.countDocuments({ recipient: first.user._id }), notesBefore + 1, 'repeat withdrawal creates no notice');
  const aNotes = await req('GET', '/api/participant/notifications', { cookie: aWait.cookie });
  assert.ok(aNotes.json.notifications.some((n) => n.action === 'promotion'));
  assert.ok(aNotes.json.unreadCount >= 2);
  const read = await req('POST', `/api/participant/notifications/${aNotes.json.notifications[0].id}/read`, { cookie: aWait.cookie });
  assert.equal(read.json.notification.read, true);
});

test('4-limit: vacancy request declined, full-event waiting allowed, blocked keeps position and is skipped', async () => {
  for (const code of ['W2', 'W3', 'W4', 'W5', 'W6', 'W7']) await makeEvent(code, { owner: org1 });
  const limited = await makeParticipant('A');
  const confirmedIds = [];
  for (const code of ['W2', 'W3', 'W4', 'W5']) {
    const r = await enter(limited, code); assert.equal(r.json.entry.status, 'confirmed'); confirmedIds.push(r.json.entry.id);
  }
  const mine = await req('GET', '/api/participant/entries', { cookie: limited.cookie });
  assert.equal(mine.json.confirmedCount, 4); assert.equal(mine.json.remainingAllowance, 0);
  assert.equal((await enter(limited, 'W6')).status, 409, 'vacancy + at limit = declined');
  assert.equal(await Entry.countDocuments({ eventCode: 'W6' }), 0);
  const filler = await makeParticipant('B');
  const fillerEntry = (await enter(filler, 'W7')).json.entry;
  const blockedEntry = (await enter(limited, 'W7')).json.entry;
  assert.equal(blockedEntry.status, 'waiting');
  const eligible = await makeParticipant('B');
  await enter(eligible, 'W7');
  const view = await req('GET', '/api/organizer/events/W7/entries', { cookie: cookies['org1@test.edu'] });
  assert.equal(view.json.waiting[0].id, blockedEntry.id);
  assert.equal(view.json.waiting[0].blocked, true);
  assert.equal(view.json.waiting[0].blockingMembers[0].email, limited.email);
  await req('POST', `/api/participant/entries/${fillerEntry.id}/withdraw`, { cookie: filler.cookie, body: {} });
  const after = await Entry.findById(blockedEntry.id).lean();
  assert.equal(after.status, 'waiting', 'blocked keeps position');
  const eligibleEntry = await Entry.findOne({ eventCode: 'W7', memberIds: eligible.user._id }).lean();
  assert.equal(eligibleEntry.status, 'confirmed', 'next eligible promoted');
  // Cross-event settle: vacancies in small (cap1) and large (cap2), both blocked for limited.
  await makeEvent('S1', { owner: org1, capacity: 1 });
  await makeEvent('L1', { owner: org1, capacity: 2 });
  const sFiller = await makeParticipant('B'); const sEntry = (await enter(sFiller, 'S1')).json.entry;
  await enter(limited, 'S1');
  const lFillers = [await makeParticipant('B'), await makeParticipant('C')];
  const lEntries = [];
  for (const f of lFillers) lEntries.push((await enter(f, 'L1')).json.entry);
  await enter(limited, 'L1');
  await req('POST', `/api/participant/entries/${sEntry.id}/withdraw`, { cookie: sFiller.cookie, body: {} });
  await req('POST', `/api/participant/entries/${lEntries[0].id}/withdraw`, { cookie: lFillers[0].cookie, body: {} });
  assert.equal((await Entry.findOne({ eventCode: 'S1', memberIds: limited.user._id }).lean()).status, 'waiting');
  await req('POST', `/api/participant/entries/${confirmedIds[0]}/withdraw`, { cookie: limited.cookie, body: {} });
  assert.equal((await Entry.findOne({ eventCode: 'S1', memberIds: limited.user._id }).lean()).status, 'confirmed', 'smallest capacity settled first');
  assert.equal((await Entry.findOne({ eventCode: 'L1', memberIds: limited.user._id }).lean()).status, 'waiting', 'limit reached again, large event stays waiting');
});

test('teams: invite/accept/decline/revoke, one team per competition, captain transfer, lock, owner withdrawal', async () => {
  await makeEvent('C1', { format: 'Competition', owner: org1, fee: 1000 });
  const captain = await makeParticipant('A');
  const m2 = await makeParticipant('B'); const m3 = await makeParticipant('C');
  const other = await makeParticipant('B'); const extra = await makeParticipant('C');
  const teamRes = await req('POST', '/api/participant/teams', { cookie: captain.cookie, body: { eventCode: 'C1', name: 'Alpha' } });
  assert.equal(teamRes.status, 201);
  const teamId = teamRes.json.team.id;
  const invite = await req('POST', `/api/participant/teams/${teamId}/invite`, { cookie: captain.cookie, body: { email: m2.email } });
  assert.equal(invite.status, 201);
  assert.equal((await req('POST', `/api/participant/teams/${teamId}/invite`, { cookie: captain.cookie, body: { email: m2.email } })).status, 409, 'no two pending invitations');
  assert.equal((await req('POST', `/api/participant/teams/${teamId}/invite`, { cookie: m3.cookie, body: { email: extra.email } })).status, 403, 'only captain invites');
  // Other team invites m2 too; accepting Alpha expires that invitation.
  const otherTeam = (await req('POST', '/api/participant/teams', { cookie: other.cookie, body: { eventCode: 'C1', name: 'Beta' } })).json.team;
  await req('POST', `/api/participant/teams/${otherTeam.id}/invite`, { cookie: other.cookie, body: { email: m2.email } });
  const m2Invites = await req('GET', '/api/participant/invitations', { cookie: m2.cookie });
  assert.equal(m2Invites.json.received.filter((i) => i.outcome === 'pending').length, 2);
  assert.equal((await req('POST', `/api/participant/invitations/${invite.json.invitation.id}/accept`, { cookie: m3.cookie })).status, 403, 'only recipient accepts');
  assert.equal((await req('POST', `/api/participant/invitations/${invite.json.invitation.id}/accept`, { cookie: m2.cookie })).status, 200);
  const m2After = await req('GET', '/api/participant/invitations', { cookie: m2.cookie });
  assert.ok(m2After.json.received.some((i) => i.teamName === 'Beta' && i.outcome === 'expired'));
  assert.equal((await req('POST', '/api/participant/teams', { cookie: m2.cookie, body: { eventCode: 'C1', name: 'Gamma' } })).status, 409, 'one team per competition');
  // Decline then re-invite m3; invite+revoke extra.
  const inv3 = (await req('POST', `/api/participant/teams/${teamId}/invite`, { cookie: captain.cookie, body: { email: m3.email } })).json.invitation;
  await req('POST', `/api/participant/invitations/${inv3.id}/decline`, { cookie: m3.cookie });
  const inv3b = (await req('POST', `/api/participant/teams/${teamId}/invite`, { cookie: captain.cookie, body: { email: m3.email } })).json.invitation;
  await req('POST', `/api/participant/invitations/${inv3b.id}/accept`, { cookie: m3.cookie });
  const invExtra = (await req('POST', `/api/participant/teams/${teamId}/invite`, { cookie: captain.cookie, body: { email: extra.email } })).json.invitation;
  await req('POST', `/api/participant/invitations/${invExtra.id}/revoke`, { cookie: captain.cookie });
  const capNotes = await req('GET', '/api/participant/notifications', { cookie: captain.cookie });
  assert.ok(capNotes.json.notifications.some((n) => n.action === 'invitation-declined'));
  assert.ok(capNotes.json.notifications.some((n) => n.action === 'invitation-accepted'));
  assert.equal((await req('POST', `/api/participant/teams/${teamId}/leave`, { cookie: captain.cookie })).status, 409, 'captain must transfer first');
  assert.equal((await req('POST', `/api/participant/teams/${teamId}/transfer`, { cookie: captain.cookie, body: { memberId: m2.user._id.toString() } })).status, 200);
  assert.equal((await req('POST', `/api/participant/teams/${teamId}/transfer`, { cookie: m2.cookie, body: { memberId: captain.user._id.toString() } })).status, 200);
  assert.equal((await req('POST', `/api/participant/teams/${teamId}/submit`, { cookie: m2.cookie })).status, 403, 'only captain submits');
  const submitted = await req('POST', `/api/participant/teams/${teamId}/submit`, { cookie: captain.cookie });
  assert.equal(submitted.json.entry.status, 'confirmed');
  assert.equal(submitted.json.entry.roster.length, 3);
  assert.equal((await req('POST', `/api/participant/teams/${teamId}/leave`, { cookie: m3.cookie })).status, 409, 'roster locked');
  // Beta completes and waits (full), pending invitation expires on submit.
  const b3 = await makeParticipant('A'); const b4 = await makeParticipant('B');
  for (const m of [extra, b3]) {
    const inv = (await req('POST', `/api/participant/teams/${otherTeam.id}/invite`, { cookie: other.cookie, body: { email: m.email } })).json.invitation;
    await req('POST', `/api/participant/invitations/${inv.id}/accept`, { cookie: m.cookie });
  }
  await req('POST', `/api/participant/teams/${otherTeam.id}/invite`, { cookie: other.cookie, body: { email: b4.email } });
  const betaEntry = (await req('POST', `/api/participant/teams/${otherTeam.id}/submit`, { cookie: other.cookie })).json.entry;
  assert.equal(betaEntry.status, 'waiting');
  const b4Invites = await req('GET', '/api/participant/invitations', { cookie: b4.cookie });
  assert.ok(b4Invites.json.received.some((i) => i.outcome === 'expired'));
  // Owner withdrawal needs reason, then Beta promoted.
  const alphaId = submitted.json.entry.id;
  assert.equal((await req('POST', `/api/organizer/events/C1/entries/${alphaId}/withdraw`, { cookie: cookies['org1@test.edu'], body: {} })).status, 400);
  const ownerWd = await req('POST', `/api/organizer/events/C1/entries/${alphaId}/withdraw`, { cookie: cookies['org1@test.edu'], body: { reason: 'Rule breach' } });
  assert.equal(ownerWd.status, 200);
  assert.equal((await Entry.findById(betaEntry.id).lean()).status, 'confirmed');
  const alphaNotes = await req('GET', '/api/participant/notifications', { cookie: m3.cookie });
  assert.ok(alphaNotes.json.notifications.some((n) => n.action === 'withdrawal' && n.message.includes('Rule breach')));
  const alphaTeam = await Team.findById(teamId).lean();
  assert.equal(alphaTeam.locked, false, 'withdrawal unlocks team');
});

test('simultaneous workshop requests never exceed capacity or duplicate', async () => {
  await makeEvent('W9', { owner: org1 });
  const people = [];
  for (let i = 0; i < 6; i += 1) people.push(await makeParticipant(['A', 'B', 'C'][i % 3]));
  const results = await Promise.all(people.map((p) => enter(p, 'W9')));
  assert.equal(results.filter((r) => r.json.entry && r.json.entry.status === 'confirmed').length, 1);
  assert.equal(results.filter((r) => r.json.entry && r.json.entry.status === 'waiting').length, 5);
  assert.equal(await Entry.countDocuments({ eventCode: 'W9', status: 'confirmed' }), 1);
});

test('clock advance crossing several closings expires waiting/invitations, unlocks, confirmations stand', async () => {
  await makeEvent('W8', { owner: org1, closing: '2027-01-08T12:00' });
  await makeEvent('C3', { format: 'Competition', owner: org2, closing: '2027-01-06T12:00', fee: 500 });
  const filler = await makeParticipant('A'); const waiter = await makeParticipant('C');
  await enter(filler, 'W8'); const waiting = (await enter(waiter, 'W8')).json.entry;
  const cap = await makeParticipant('A'); const invitee = await makeParticipant('B');
  const team = (await req('POST', '/api/participant/teams', { cookie: cap.cookie, body: { eventCode: 'C3', name: 'ClockTeam' } })).json.team;
  await req('POST', `/api/participant/teams/${team.id}/invite`, { cookie: cap.cookie, body: { email: invitee.email } });
  const adv = await req('POST', '/api/admin/festival/advance-clock', { cookie: cookies['admin@test.edu'], body: { clock: '2027-01-09T12:00' } });
  assert.equal(adv.status, 200, JSON.stringify(adv.json));
  assert.equal((await Entry.findById(waiting.id).lean()).status, 'expired');
  assert.equal((await Entry.findOne({ eventCode: 'W8', memberIds: filler.user._id }).lean()).status, 'confirmed');
  const inv = await Invitation.findOne({ eventCode: 'C3', recipient: invitee.user._id }).lean();
  assert.equal(inv.outcome, 'expired');
  const notes = await req('GET', '/api/participant/notifications', { cookie: waiter.cookie });
  assert.ok(notes.json.notifications.some((n) => n.action === 'waiting-expired'));
  // Entry into closed event rejected, nothing created.
  const late = await makeParticipant('A');
  assert.equal((await enter(late, 'W8')).status, 409);
  assert.equal(await Entry.countDocuments({ eventCode: 'W8', memberIds: late.user._id }), 0);
});
