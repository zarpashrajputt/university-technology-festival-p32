'use strict';

/**
 * End-to-end API integration test against an in-memory MongoDB replica set
 * (so the transactional constraint path is exercised, as on Atlas).
 * Run with: npm run test:integration
 */

const crypto = require('crypto');
process.env.NODE_ENV = 'test';
// Ephemeral, generated per run — no test credentials are stored in the repo.
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
const TEST_PASSWORD = `Test-${crypto.randomBytes(12).toString('hex')}!`;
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
const { parseFestivalFirstDate, parseMinuteDateTime } = require('../src/utils/time');

let replSet;
let server;
let base;
const cookies = {};

async function req(method, path, { cookie, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json, setCookie: res.headers.get('set-cookie') };
}

async function login(email) {
  const { status, json, setCookie } = await req('POST', '/api/auth/login', {
    body: { email, password: TEST_PASSWORD },
  });
  assert.equal(status, 200, `login ${email}: ${JSON.stringify(json)}`);
  return setCookie.split(';')[0];
}

const eventBody = (code, overrides = {}) => ({
  code,
  title: `Event ${code}`,
  description: `Description for ${code}`,
  format: 'Competition',
  capacity: 10,
  fee: 1000,
  openingAt: '2027-01-10T09:00',
  closingAt: '2027-01-12T09:00',
  ...overrides,
});

test.before(async () => {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, oplogSize: 20 },
    instanceOpts: [{ args: ['--wiredTigerCacheSizeGB', '0.25'] }],
  });
  await mongoose.connect(replSet.getUri());
  await Promise.all([User.init(), Festival.init(), Event.init()]);

  const passwordHash = await bcrypt.hash(TEST_PASSWORD, 12);
  await Festival.create({
    key: 'main',
    profileId: 'P32',
    title: 'University Technology Festival',
    firstDate: parseFestivalFirstDate('2027-01-15'),
    clock: parseMinuteDateTime('2027-01-01T09:00', 'clock'),
    datesLocked: false,
  });
  await User.create([
    { name: 'Admin', email: 'admin@test.edu', passwordHash, role: 'admin' },
    { name: 'Organizer One', email: 'org1@test.edu', passwordHash, role: 'organizer' },
    { name: 'Organizer Two', email: 'org2@test.edu', passwordHash, role: 'organizer' },
    { name: 'Judge One', email: 'judge@test.edu', passwordHash, role: 'judge' },
  ]);

  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;

  cookies.admin = await login('admin@test.edu');
  cookies.org1 = await login('org1@test.edu');
  cookies.org2 = await login('org2@test.edu');
  cookies.judge = await login('judge@test.edu');
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

test('participant self-registration, duplicate email, and role escalation rejection', async () => {
  const register = await req('POST', '/api/auth/register', {
    body: {
      name: 'Areeba Khan',
      email: '  Areeba@Test.edu ',
      password: TEST_PASSWORD,
      university: 'University of Lahore',
      division: 'A',
    },
  });
  assert.equal(register.status, 201);
  assert.equal(register.json.user.role, 'participant');
  assert.equal(register.json.user.email, 'areeba@test.edu');
  cookies.participant = register.setCookie.split(';')[0];

  const duplicate = await req('POST', '/api/auth/register', {
    body: {
      name: 'Copy',
      email: 'AREEBA@test.edu',
      password: TEST_PASSWORD,
      university: 'Other University',
      division: 'B',
    },
  });
  assert.equal(duplicate.status, 409);

  const escalation = await req('POST', '/api/auth/register', {
    body: {
      name: 'Sneaky',
      email: 'sneaky@test.edu',
      password: TEST_PASSWORD,
      university: 'Other University',
      division: 'B',
      role: 'organizer',
    },
  });
  assert.equal(escalation.status, 400);
  assert.equal(await User.countDocuments({ email: 'sneaky@test.edu' }), 0);
});

test('judge can sign in and see identity only — no organizer/admin/participant privileges', async () => {
  const me = await req('GET', '/api/auth/me', { cookie: cookies.judge });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.role, 'judge');

  for (const path of ['/api/organizer/dashboard', '/api/admin/dashboard', '/api/participant/dashboard', '/api/admin/users']) {
    const res = await req('GET', path, { cookie: cookies.judge });
    assert.equal(res.status, 403, `${path} should be 403 for judge`);
  }
  const create = await req('POST', '/api/organizer/events', {
    cookie: cookies.judge,
    body: eventBody('JUDGE1'),
  });
  assert.equal(create.status, 403);
});

test('drafts are invisible publicly and via direct URL to non-owners', async () => {
  for (const code of ['COMP1', 'COMP2', 'COMP3']) {
    const created = await req('POST', '/api/organizer/events', {
      cookie: cookies.org1,
      body: eventBody(code),
    });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    assert.equal(created.json.event.publicationStatus, 'Draft');
    assert.equal(created.json.event.state, 'Draft');
  }

  const catalog = await req('GET', '/api/events');
  assert.equal(catalog.json.total, 0);
  const home = await req('GET', '/api/festival');
  assert.equal(home.json.totalPublishedEvents, 0);
  assert.equal(home.json.festival.profileId, 'P32');
  assert.deepEqual(home.json.festival.festivalDates, ['2027-01-15', '2027-01-16', '2027-01-17']);

  assert.equal((await req('GET', '/api/events/COMP1')).status, 404);
  assert.equal((await req('GET', '/api/events/COMP1', { cookie: cookies.org2 })).status, 404);
  assert.equal((await req('GET', '/api/events/COMP1', { cookie: cookies.participant })).status, 404);
  assert.equal((await req('GET', '/api/events/COMP1', { cookie: cookies.org1 })).status, 200);
  assert.equal((await req('GET', '/api/events/COMP1', { cookie: cookies.admin })).status, 200);

  // Another organizer cannot edit or publish someone else's event.
  const edit = await req('PATCH', '/api/organizer/events/COMP1', {
    cookie: cookies.org2,
    body: { title: 'Hijacked' },
  });
  assert.equal(edit.status, 403);
  const publish = await req('POST', '/api/organizer/events/COMP1/publish', { cookie: cookies.org2 });
  assert.equal(publish.status, 403);
});

test('assigned constraint: third overlapping same-fee competition is rejected, data unchanged', async () => {
  assert.equal((await req('POST', '/api/organizer/events/COMP1/publish', { cookie: cookies.org1 })).status, 200);
  assert.equal((await req('POST', '/api/organizer/events/COMP2/publish', { cookie: cookies.org1 })).status, 200);

  const third = await req('POST', '/api/organizer/events/COMP3/publish', { cookie: cookies.org1 });
  assert.equal(third.status, 409);
  assert.match(third.json.error.message, /at most 2 published competitions with the same fee/);

  const stored = await Event.findOne({ code: 'COMP3' }).lean();
  assert.equal(stored.publicationStatus, 'Draft');
  const home = await req('GET', '/api/festival');
  assert.equal(home.json.totalPublishedEvents, 2);
  assert.deepEqual(home.json.nextEvents.map((e) => e.code), ['COMP1', 'COMP2']);
});

test('first publication locks festival dates; clock cannot move backwards', async () => {
  const move = await req('PATCH', '/api/admin/festival', {
    cookie: cookies.admin,
    body: { firstDate: '2027-01-16' },
  });
  assert.equal(move.status, 409);
  assert.match(move.json.error.message, /permanently locked/);

  const same = await req('PATCH', '/api/admin/festival', {
    cookie: cookies.admin,
    body: { title: 'University Technology Festival', firstDate: '2027-01-15' },
  });
  assert.equal(same.status, 200);

  const backwards = await req('POST', '/api/admin/festival/advance-clock', {
    cookie: cookies.admin,
    body: { clock: '2027-01-01T09:00' },
  });
  assert.equal(backwards.status, 400);
});

test('touching windows publish fine; edit into a violation is rejected unchanged', async () => {
  // COMP3 rescheduled to open exactly when COMP1/COMP2 close: no overlap.
  const reschedule = await req('PATCH', '/api/organizer/events/COMP3', {
    cookie: cookies.org1,
    body: { openingAt: '2027-01-12T09:00', closingAt: '2027-01-13T09:00' },
  });
  assert.equal(reschedule.status, 200);
  assert.equal((await req('POST', '/api/organizer/events/COMP3/publish', { cookie: cookies.org1 })).status, 200);

  // COMP4 at a different fee overlaps freely, but editing its fee to 1000
  // would make 3 same-fee competitions overlap (COMP1, COMP2, COMP4).
  await req('POST', '/api/organizer/events', {
    cookie: cookies.org1,
    body: eventBody('COMP4', { fee: 2000, openingAt: '2027-01-11T09:00', closingAt: '2027-01-11T12:00' }),
  });
  assert.equal((await req('POST', '/api/organizer/events/COMP4/publish', { cookie: cookies.org1 })).status, 200);

  const badEdit = await req('PATCH', '/api/organizer/events/COMP4', {
    cookie: cookies.org1,
    body: { fee: 1000 },
  });
  assert.equal(badEdit.status, 409);
  assert.equal((await Event.findOne({ code: 'COMP4' }).lean()).fee, 2000);
});

test('unpublish releases the slot immediately', async () => {
  assert.equal((await req('POST', '/api/organizer/events/COMP2/unpublish', { cookie: cookies.org1 })).status, 200);
  // Now only COMP1 overlaps COMP4 at fee 1000, so the fee edit succeeds.
  const edit = await req('PATCH', '/api/organizer/events/COMP4', {
    cookie: cookies.org1,
    body: { fee: 1000 },
  });
  assert.equal(edit.status, 200);
  // Republishing COMP2 would again make 3 overlap, so it is rejected.
  assert.equal((await req('POST', '/api/organizer/events/COMP2/publish', { cookie: cookies.org1 })).status, 409);
  // Free the slot again and COMP2 publishes.
  assert.equal((await req('POST', '/api/organizer/events/COMP4/unpublish', { cookie: cookies.org1 })).status, 200);
  assert.equal((await req('POST', '/api/organizer/events/COMP2/publish', { cookie: cookies.org1 })).status, 200);
});

test('catalog search, filters, sort and pagination (6 per page, total before pagination)', async () => {
  for (let i = 1; i <= 5; i += 1) {
    const code = `WORK${i}`;
    await req('POST', '/api/organizer/events', {
      cookie: cookies.org2,
      body: eventBody(code, {
        title: i === 1 ? 'Robotics Basics' : `Workshop Number ${i}`,
        format: 'Workshop',
        fee: i * 100,
        openingAt: '2027-01-10T09:00',
        closingAt: '2027-01-12T09:00',
      }),
    });
    assert.equal((await req('POST', `/api/organizer/events/${code}/publish`, { cookie: cookies.org2 })).status, 200);
  }

  // Published: COMP1, COMP2, COMP3, WORK1..WORK5 = 8.
  const page1 = await req('GET', '/api/events');
  assert.equal(page1.json.total, 8);
  assert.equal(page1.json.events.length, 6);
  assert.equal(page1.json.totalPages, 2);
  const page2 = await req('GET', '/api/events?page=2');
  assert.equal(page2.json.events.length, 2);
  assert.equal(page2.json.total, 8);

  const search = await req('GET', '/api/events?search=%20robotics%20');
  assert.equal(search.json.total, 1);
  assert.equal(search.json.events[0].code, 'WORK1');

  const workshops = await req('GET', '/api/events?format=Workshop&sort=fee-desc');
  assert.equal(workshops.json.total, 5);
  assert.deepEqual(workshops.json.events.map((e) => e.code), ['WORK5', 'WORK4', 'WORK3', 'WORK2', 'WORK1']);

  const upcoming = await req('GET', '/api/events?state=Upcoming');
  assert.equal(upcoming.json.total, 8);
  const open = await req('GET', '/api/events?state=Open');
  assert.equal(open.json.total, 0);
  assert.equal((await req('GET', '/api/events?sort=bogus')).status, 400);
});

test('at opening: publish/unpublish stop, only title/description remain editable', async () => {
  const advance = await req('POST', '/api/admin/festival/advance-clock', {
    cookie: cookies.admin,
    body: { clock: '2027-01-10T09:00' },
  });
  assert.equal(advance.status, 200);

  const details = await req('GET', '/api/events/COMP1');
  assert.equal(details.json.event.state, 'Open');
  assert.equal(details.json.event.organizerName, 'Organizer One');

  assert.equal((await req('POST', '/api/organizer/events/COMP1/unpublish', { cookie: cookies.org1 })).status, 409);

  const titleEdit = await req('PATCH', '/api/organizer/events/COMP1', {
    cookie: cookies.org1,
    body: { title: 'Event COMP1 (Updated)' },
  });
  assert.equal(titleEdit.status, 200);

  const feeEdit = await req('PATCH', '/api/organizer/events/COMP1', {
    cookie: cookies.org1,
    body: { fee: 500 },
  });
  assert.equal(feeEdit.status, 409);
  assert.equal((await Event.findOne({ code: 'COMP1' }).lean()).fee, 1000);

  // A draft whose opening has passed cannot be published until rescheduled.
  await req('POST', '/api/organizer/events', {
    cookie: cookies.org1,
    body: eventBody('LATE1', { format: 'Workshop', openingAt: '2027-01-09T09:00', closingAt: '2027-01-14T09:00' }),
  });
  assert.equal((await req('POST', '/api/organizer/events/LATE1/publish', { cookie: cookies.org1 })).status, 409);
});

test('clock jump across multiple boundaries keeps every total in agreement', async () => {
  const advance = await req('POST', '/api/admin/festival/advance-clock', {
    cookie: cookies.admin,
    body: { clock: '2027-01-14T09:00' },
  });
  assert.equal(advance.status, 200);

  const home = await req('GET', '/api/festival');
  assert.equal(home.json.totalPublishedEvents, 8);
  assert.equal(home.json.nextEvents.length, 0);

  const closed = await req('GET', '/api/events?state=Closed');
  assert.equal(closed.json.total, 8);

  const adminDash = await req('GET', '/api/admin/dashboard', { cookie: cookies.admin });
  assert.equal(adminDash.json.eventTotals.Closed, 8);
  assert.equal(adminDash.json.eventTotals.Draft, 2); // COMP4, LATE1
  assert.equal(adminDash.json.accountTotals.participant, 1);
  assert.equal(adminDash.json.accountTotals.organizer, 2);
  assert.equal(adminDash.json.accountTotals.judge, 1);
  assert.equal(adminDash.json.accountTotals.admin, 1);

  const orgDash = await req('GET', '/api/organizer/dashboard', { cookie: cookies.org1 });
  assert.equal(orgDash.json.counts.Closed, 3); // COMP1, COMP2, COMP3
  assert.equal(orgDash.json.counts.Draft, 2);
});

test('participant profile edits name/university only; admin user management', async () => {
  const edit = await req('PATCH', '/api/participant/profile', {
    cookie: cookies.participant,
    body: { name: 'Areeba K.', university: 'FAST NUCES' },
  });
  assert.equal(edit.status, 200);
  assert.equal(edit.json.user.name, 'Areeba K.');

  const emailEdit = await req('PATCH', '/api/participant/profile', {
    cookie: cookies.participant,
    body: { email: 'new@test.edu' },
  });
  assert.equal(emailEdit.status, 400);

  const duplicateJudge = await req('POST', '/api/admin/users', {
    cookie: cookies.admin,
    body: { name: 'Judge Two', email: 'areeba@test.edu', password: TEST_PASSWORD, role: 'judge' },
  });
  assert.equal(duplicateJudge.status, 409);

  const createJudge = await req('POST', '/api/admin/users', {
    cookie: cookies.admin,
    body: { name: 'Judge Two', email: 'judge2@test.edu', password: TEST_PASSWORD, role: 'judge' },
  });
  assert.equal(createJudge.status, 201);

  const createAdmin = await req('POST', '/api/admin/users', {
    cookie: cookies.admin,
    body: { name: 'Admin Two', email: 'admin2@test.edu', password: TEST_PASSWORD, role: 'admin' },
  });
  assert.equal(createAdmin.status, 400);

  const judges = await req('GET', '/api/admin/users?role=judge&search=judge', { cookie: cookies.admin });
  assert.equal(judges.json.total, 2);
});

test('logout invalidates the session server-side: old token replay is 401, new login works', async () => {
  // Fresh dedicated session for the participant registered earlier.
  const sessionA = await login('areeba@test.edu');
  const sessionB = await login('areeba@test.edu');
  assert.notEqual(sessionA, sessionB, 'each login must issue a distinct token (unique jti)');
  assert.equal((await req('GET', '/api/auth/me', { cookie: sessionA })).status, 200);

  const logout = await req('POST', '/api/auth/logout', { cookie: sessionA });
  assert.equal(logout.status, 200);

  // Replaying the exact old cookie must now be rejected...
  assert.equal((await req('GET', '/api/auth/me', { cookie: sessionA })).status, 401);
  // ...and so must replaying it as a Bearer token.
  const rawToken = sessionA.split('=')[1];
  const bearerReplay = await fetch(`${base}/api/auth/me`, {
    headers: { authorization: `Bearer ${rawToken}` },
  });
  assert.equal(bearerReplay.status, 401);

  // Only the logged-out session dies; the other session still works.
  assert.equal((await req('GET', '/api/auth/me', { cookie: sessionB })).status, 200);

  // A newly logged-in session works normally.
  const sessionC = await login('areeba@test.edu');
  const me = await req('GET', '/api/auth/me', { cookie: sessionC });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.email, 'areeba@test.edu');

  // Repeat logout with the already-revoked token is harmless (200, still 401 after).
  assert.equal((await req('POST', '/api/auth/logout', { cookie: sessionA })).status, 200);
  assert.equal((await req('GET', '/api/auth/me', { cookie: sessionA })).status, 401);
});
