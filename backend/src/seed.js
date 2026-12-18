'use strict';

/**
 * Seed script — Stage 3.
 *
 * Creates: configured festival, admin, 2 organizers (judge optional),
 * 8 published events (Workshop + Competition; Upcoming/Open/Closed) and
 * 1 draft that demonstrates the assigned constraint rejection.
 *
 * Credentials come ONLY from environment variables and are never printed:
 *   SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD
 *   SEED_ORGANIZER1_EMAIL / SEED_ORGANIZER1_PASSWORD
 *   SEED_ORGANIZER2_EMAIL / SEED_ORGANIZER2_PASSWORD
 *   SEED_JUDGE_EMAIL / SEED_JUDGE_PASSWORD        (optional, both or neither)
 *   SEED_PARTICIPANT_EMAIL / SEED_PARTICIPANT_PASSWORD (Task 2, optional)
 *   SEED_PARTICIPANT_UNIVERSITY / SEED_PARTICIPANT_DIVISION (optional)
 * Optional: SEED_ADMIN_NAME, SEED_ORGANIZER1_NAME, SEED_ORGANIZER2_NAME,
 *           SEED_JUDGE_NAME, SEED_FESTIVAL_TITLE, SEED_FESTIVAL_FIRST_DATE,
 *           SEED_FESTIVAL_CLOCK, SEED_RESET=true
 *
 * Default festival: 20–22 Jan 2027, clock 5 Jan 2027 12:00 PKT
 * (15 days before the festival; requirement is at least 7).
 *
 * Safety: refuses to run over existing data unless SEED_RESET=true,
 * which deletes all users, events and the festival configuration first.
 * Run from backend/:  npm run seed
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const User = require('./models/User');
const Festival = require('./models/Festival');
const Event = require('./models/Event');
const Entry = require('./models/Entry');
const Team = require('./models/Team');
const Invitation = require('./models/Invitation');
const Notification = require('./models/Notification');
const Counter = require('./models/Counter');
const RevokedToken = require('./models/RevokedToken');
const { parseFestivalFirstDate, parseMinuteDateTime, formatPKT, DAY_MS } = require('./utils/time');
const { normalizeEmail, validatePassword, validateEventWindow } = require('./utils/validation');
const { countByState, computeState } = require('./domain/eventState');
const { checkSameFeeCompetitionConstraint } = require('./domain/constraint');

function requiredEnv(name) {
  const value = process.env[name];
  if (!value || value.trim() === '') {
    throw new Error(
      `Missing required environment variable ${name}. ` +
        'Set seed credentials in backend/.env (see .env.example) — never hard-code them.'
    );
  }
  return value.trim();
}

function accountFromEnv(prefix, defaultName, role, { required = true } = {}) {
  const emailRaw = process.env[`${prefix}_EMAIL`];
  const passwordRaw = process.env[`${prefix}_PASSWORD`];
  if (!required && !emailRaw && !passwordRaw) return null;
  if (!required && (!emailRaw || !passwordRaw)) {
    throw new Error(`Set both ${prefix}_EMAIL and ${prefix}_PASSWORD, or neither.`);
  }
  return {
    name: (process.env[`${prefix}_NAME`] || defaultName).trim(),
    email: normalizeEmail(required ? requiredEnv(`${prefix}_EMAIL`) : emailRaw),
    password: validatePassword(required ? requiredEnv(`${prefix}_PASSWORD`) : passwordRaw),
    role,
    university: null,
    division: null,
  };
}

async function seed({ manageConnection = true } = {}) {
  const mongoUri = requiredEnv('MONGODB_URI');

  const title = (process.env.SEED_FESTIVAL_TITLE || 'University Technology Festival').trim();
  const firstDate = parseFestivalFirstDate(process.env.SEED_FESTIVAL_FIRST_DATE || '2027-01-20');
  const clock = parseMinuteDateTime(process.env.SEED_FESTIVAL_CLOCK || '2027-01-05T12:00', 'Festival clock');

  const daysBeforeFestival = (firstDate.getTime() - clock.getTime()) / DAY_MS;
  if (daysBeforeFestival < 7) {
    throw new Error(
      `Seed clock must be at least 7 days before the first festival date (currently ${daysBeforeFestival.toFixed(1)}).`
    );
  }
  if (daysBeforeFestival < 12) {
    throw new Error(
      'Seed demo windows need the clock at least 12 days before the first festival date; ' +
        'use the default clock or move the festival later.'
    );
  }

  // Event windows are defined relative to the seed clock, so the states
  // below hold for any valid seed dates. Offsets are in days from the clock.
  const at = (days) => new Date(clock.getTime() + days * DAY_MS);
  const organizerIndex = { org1: 1, org2: 2 }; // positions in `accounts`
  const eventDefs = [
    // Closed
    { code: 'WS1', title: 'Web Development Basics', format: 'Workshop', fee: 500, capacity: 20, openingAt: at(-4), closingAt: at(-2), publicationStatus: 'Published', owner: 'org1' },
    { code: 'CP2', title: 'Speed Coding Challenge', format: 'Competition', fee: 2000, capacity: 16, openingAt: at(-3), closingAt: at(-1), publicationStatus: 'Published', owner: 'org2' },
    // Open (CP1 and CP2 are the two overlapping same-fee competitions)
    { code: 'CP1', title: 'Hackathon Sprint', format: 'Competition', fee: 2000, capacity: 18, openingAt: at(-2), closingAt: at(3), publicationStatus: 'Published', owner: 'org1' },
    { code: 'WS2', title: 'AI Tools Workshop', format: 'Workshop', fee: 1000, capacity: 22, openingAt: at(-1), closingAt: at(2), publicationStatus: 'Published', owner: 'org1' },
    // Upcoming (CP3 opens exactly when CP1 closes — touching, allowed)
    { code: 'CP4', title: 'Robotics Competition', format: 'Competition', fee: 3000, capacity: 12, openingAt: at(2), closingAt: at(5), publicationStatus: 'Published', owner: 'org2' },
    { code: 'CP3', title: 'App Development Contest', format: 'Competition', fee: 2000, capacity: 18, openingAt: at(3), closingAt: at(6), publicationStatus: 'Published', owner: 'org2' },
    { code: 'CP6', title: 'Cyber Security Challenge', format: 'Competition', fee: 2000, capacity: 14, openingAt: at(4), closingAt: at(7), publicationStatus: 'Published', owner: 'org1' },
    { code: 'WS3', title: 'Data Science Workshop', format: 'Workshop', fee: 1500, capacity: 20, openingAt: at(5), closingAt: at(8), publicationStatus: 'Published', owner: 'org2' },
    // Draft demo: publishing CP5 would make 3 same-fee (PKR 2000)
    // competitions overlap (CP3 + CP6 + CP5), so Publish must be rejected.
    { code: 'CP5', title: 'Game Development Contest', format: 'Competition', fee: 2000, capacity: 10, openingAt: at(1), closingAt: at(5), publicationStatus: 'Draft', owner: 'org1' },
  ].map((def) => ({
    ...def,
    description: `${def.title} at the University Technology Festival. Registration window shown in Pakistan time.`,
  }));

  // Self-check the seed data against the real business rules before writing.
  const festivalDraft = { firstDate, clock };
  for (const def of eventDefs) validateEventWindow(def, festivalDraft);
  const published = eventDefs.filter((e) => e.publicationStatus === 'Published');
  for (const candidate of published) {
    const result = checkSameFeeCompetitionConstraint(
      candidate,
      published.filter((e) => e.code !== candidate.code)
    );
    if (!result.ok) throw new Error(`Seed data violates the assigned constraint: ${result.reason}`);
  }
  const draftCheck = checkSameFeeCompetitionConstraint(
    { ...eventDefs.find((e) => e.code === 'CP5'), publicationStatus: 'Published' },
    published
  );
  if (draftCheck.ok) throw new Error('Seed draft CP5 should demonstrate a constraint rejection but does not.');
  const counts = countByState(eventDefs, clock);
  if (counts.Upcoming === 0 || counts.Open === 0 || counts.Closed === 0 || published.length < 7) {
    throw new Error(`Seed data must cover Upcoming/Open/Closed with at least 7 published events: ${JSON.stringify(counts)}`);
  }

  if (manageConnection) await mongoose.connect(mongoUri);
  try {
    await Promise.all([User.init(), Festival.init(), Event.init(), Entry.init(), Team.init(), Invitation.init(), Notification.init(), Counter.init()]);
    const [existingUsers, existingEvents, existingFestival] = await Promise.all([
      User.countDocuments(),
      Event.countDocuments(),
      Festival.countDocuments(),
    ]);
    if (existingUsers + existingEvents + existingFestival > 0) {
      if (process.env.SEED_RESET !== 'true') {
        throw new Error(
          'Database already contains festival data. Refusing to overwrite it. ' +
            'Set SEED_RESET=true to delete all users, events and festival configuration and seed again.'
        );
      }
      await Promise.all([User.deleteMany({}), Event.deleteMany({}), Festival.deleteMany({}), Entry.deleteMany({}), Team.deleteMany({}), Invitation.deleteMany({}), Notification.deleteMany({}), Counter.deleteMany({}), RevokedToken.deleteMany({})]);
      console.log('SEED_RESET=true: existing users, events and festival configuration deleted.');
    }

    const accounts = [
      accountFromEnv('SEED_ADMIN', 'Festival Admin', 'admin'),
      accountFromEnv('SEED_ORGANIZER1', 'Organizer One', 'organizer'),
      accountFromEnv('SEED_ORGANIZER2', 'Organizer Two', 'organizer'),
      accountFromEnv('SEED_JUDGE', 'Festival Judge', 'judge', { required: false }),
      // Task 2: dedicated participant for submission (optional env, both or neither).
      (() => {
        const participant = accountFromEnv('SEED_PARTICIPANT', 'Festival Participant', 'participant', { required: false });
        if (participant) {
          participant.university = (process.env.SEED_PARTICIPANT_UNIVERSITY || 'University of Lahore').trim();
          const division = (process.env.SEED_PARTICIPANT_DIVISION || 'A').trim().toUpperCase();
          if (!['A', 'B', 'C'].includes(division)) throw new Error('SEED_PARTICIPANT_DIVISION must be A, B, or C.');
          participant.division = division;
        }
        return participant;
      })(),
    ].filter(Boolean);
    const emails = accounts.map((a) => a.email);
    if (new Set(emails).size !== emails.length) {
      throw new Error('Seed account emails must all be different (emails are unique across roles).');
    }

    const createdUsers = [];
    for (const account of accounts) {
      const { password, ...rest } = account;
      createdUsers.push(
        await User.create({ ...rest, passwordHash: await bcrypt.hash(password, 12) })
      );
    }

    const festival = await Festival.create({
      key: 'main',
      profileId: 'P32',
      title,
      firstDate,
      clock,
      datesLocked: true, // published events exist, so festival dates are locked
    });

    const createdEvents = await Event.create(
      eventDefs.map(({ owner, ...def }) => ({
        ...def,
        organizer: createdUsers[organizerIndex[owner]]._id,
      }))
    );

    console.log('\nSeed complete.');
    console.log(`Festival: ${festival.title} (P32), first date ${process.env.SEED_FESTIVAL_FIRST_DATE || '2027-01-20'}, clock ${formatPKT(clock)} (${daysBeforeFestival.toFixed(0)} days before the festival)`);
    console.log('Accounts (passwords are the SEED_*_PASSWORD values you set — share them privately, never commit them):');
    for (const user of createdUsers) console.log(`  ${user.role.padEnd(10)} ${user.email}`);
    console.log('Events:');
    for (const event of createdEvents) {
      const state = event.publicationStatus === 'Draft' ? 'Draft' : computeState(event, clock);
      console.log(
        `  ${event.code.padEnd(5)} ${event.format.padEnd(12)} PKR ${String(event.fee).padEnd(5)} ${state.padEnd(9)} ${formatPKT(event.openingAt)} -> ${formatPKT(event.closingAt)}`
      );
    }
    console.log(`Totals: ${JSON.stringify(counts)}`);
    console.log('Demo: sign in as Organizer One and try to Publish draft CP5 — it must be rejected by the same-fee overlap rule.');
  } finally {
    if (manageConnection) await mongoose.disconnect();
  }
}

/**
 * Seed only when the database has no festival data yet. Used by the server
 * when SEED_ON_START=true (first deploy); existing data is never overwritten,
 * and no seed credentials are needed once data exists.
 */
async function seedIfEmpty() {
  await Promise.all([User.init(), Festival.init(), Event.init(), Entry.init(), Team.init(), Invitation.init(), Notification.init(), Counter.init()]);
  const [users, events, festivals] = await Promise.all([
    User.countDocuments(),
    Event.countDocuments(),
    Festival.countDocuments(),
  ]);
  if (users + events + festivals > 0) {
    console.log('SEED_ON_START: festival data already exists, skipping seed.');
    return false;
  }
  console.log('SEED_ON_START: empty database, seeding festival data...');
  await seed({ manageConnection: false });
  return true;
}

if (require.main === module) {
  seed().catch((err) => {
    console.error(`Seed failed: ${err.message}`);
    process.exit(1);
  });
}

module.exports = { seed, seedIfEmpty };
