# University Technology Festival — Profile P32

Complete MERN app for a 3-day university technology festival:
Node/Express API, MongoDB with Mongoose, React (Vite) frontend, JWT auth,
bcrypt password hashing. **No secrets in the repo** — all configuration and
seed credentials come from environment variables.

- **Live:** https://university-technology-festival-p32.vercel.app
  (Vercel single project: React frontend + serverless Express API, MongoDB Atlas)
- Deployment: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
  (Atlas + Render/Railway backend + Vercel/Netlify frontend, HTTPS)
- Manual tests: [docs/MANUAL_TEST_CHECKLIST.md](docs/MANUAL_TEST_CHECKLIST.md)

## Folder structure

```text
university-technology-festival-p32/
├── .gitignore
├── README.md
├── package.json                  # convenience scripts
├── render.yaml                   # Render Blueprint (backend)
├── docs/
│   ├── DEPLOYMENT.md
│   └── MANUAL_TEST_CHECKLIST.md
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── railway.json              # Railway config (root directory = backend)
│   ├── integration/
│   │   └── api.integration.test.js
│   ├── tests/                    # unit tests (constraint, state, sorting, time)
│   └── src/
│       ├── app.js  server.js  config.js  db.js  seed.js
│       ├── domain/               # constraint sweep-line, computed state, sorting
│       ├── middleware/           # JWT auth + role guards, error handler
│       ├── models/               # User, Festival, Event
│       ├── routes/               # auth, public, participant, organizer, admin
│       ├── services/             # festival/event logic, transactions
│       └── utils/                # PKT time, validation, serialization, mutex
└── frontend/
    ├── .env.example
    ├── package.json
    ├── vite.config.js            # dev proxy /api -> localhost:5000
    ├── vercel.json               # SPA fallback rewrite (Vercel)
    ├── public/_redirects         # SPA fallback (Netlify)
    └── src/
        ├── main.jsx  App.jsx     # 11 routes, each directly URL-accessible
        ├── api.js  auth.jsx  components.jsx  styles.css
        └── pages/                # public, authPages, participant, organizer, admin
```

## Task 2 additions

Entries (workshop individual, competition team of 3–5), 4-confirmation
allowance, waiting list ordered division A → C → B then request sequence,
blocked claims keep position, cross-event promotion (smallest capacity,
then code), teams/invitations, notifications with persistent read status,
and clock-advance expiry. Participant views: My Entries `/my-entries`,
My Teams `/my-teams`, Invitations `/invitations`, Notifications
`/notifications`. Organizers inspect entries/queue/blockers and withdraw
with a reason from Manage Events. Seed a dedicated participant with
`SEED_PARTICIPANT_EMAIL` / `SEED_PARTICIPANT_PASSWORD` (see
`backend/.env.example`); credentials stay out of GitHub.

## The 11 views (Task 1, plus Task 2 participant views above)

| # | View | Route | Who |
| --- | --- | --- | --- |
| 1 | Home | `/` | Public |
| 2 | Events | `/events` | Public |
| 3 | Event Details | `/events/:code` | Public; drafts owner/admin only |
| 4 | Sign In | `/sign-in` | Public |
| 5 | Register | `/register` | Public (participants) |
| 6 | Participant Dashboard | `/participant` | Participant |
| 7 | My Profile | `/profile` | Participant |
| 8 | Organizer Dashboard | `/organizer` | Organizer |
| 9 | Manage Events | `/organizer/events` | Organizer |
| 10 | Admin Dashboard | `/admin` | Admin |
| 11 | Users | `/admin/users` | Admin |

Menus show Home and Events always, role-specific links after sign-in, and
Sign Out. Judges sign in and see identity only. Refresh preserves the
current view via the SPA fallback. Exact labels are used throughout:
Register, Sign In, Sign Out, Create Event, Save, Publish, Unpublish,
Create User, Advance Clock.

## Environment variables

Backend (`backend/.env`, see `backend/.env.example`):

| Variable | Required | Purpose |
| --- | --- | --- |
| `NODE_ENV` | No | `production` enables Secure + SameSite=None auth cookie |
| `PORT` | No | API port; Render/Railway inject their own |
| `MONGODB_URI` | **Yes** | Atlas connection string (secret) |
| `JWT_SECRET` | **Yes** | JWT signing secret, ≥32 chars in production (secret) |
| `JWT_EXPIRES_IN` | No | Token lifetime, default `7d` |
| `CLIENT_ORIGIN` | Production | Comma-separated frontend origins for CORS |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Seed | Seeded admin (secret) |
| `SEED_ORGANIZER1_EMAIL` / `SEED_ORGANIZER1_PASSWORD` | Seed | Seeded organizer 1 (secret) |
| `SEED_ORGANIZER2_EMAIL` / `SEED_ORGANIZER2_PASSWORD` | Seed | Seeded organizer 2 (secret) |
| `SEED_JUDGE_EMAIL` / `SEED_JUDGE_PASSWORD` | Optional | Seeded judge (secret) |
| `SEED_*_NAME`, `SEED_FESTIVAL_*`, `SEED_RESET` | Optional | Seed names/dates/reset switch |

Frontend (`frontend/.env`, see `frontend/.env.example`):

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | Backend origin, no trailing slash, no `/api`. Empty locally = Vite proxy |

Test credentials are shared privately, never committed. Placeholder only:

| Role | Email | Password |
| --- | --- | --- |
| Admin | `<SEED_ADMIN_EMAIL>` | `<shared privately>` |
| Organizer One | `<SEED_ORGANIZER1_EMAIL>` | `<shared privately>` |
| Organizer Two | `<SEED_ORGANIZER2_EMAIL>` | `<shared privately>` |
| Judge (if seeded) | `<SEED_JUDGE_EMAIL>` | `<shared privately>` |

## Run locally

```bash
# Backend
cd backend
cp .env.example .env     # fill MONGODB_URI, JWT_SECRET, SEED_* values
npm install
npm run seed             # festival + admin + 2 organizers + 8 published events + 1 draft
npm run dev              # http://localhost:5000

# Frontend (new terminal)
cd frontend
cp .env.example .env     # VITE_API_BASE_URL can stay empty locally
npm install
npm run dev              # http://localhost:5173
```

Seed defaults: festival **20–22 Jan 2027**, clock **5 Jan 2027 12:00 PKT**
(15 days before; requirement is at least 7). Published events cover
Workshop/Competition and Upcoming/Open/Closed, including two overlapping
same-fee (PKR 2000) competitions and a touching-window pair. Draft `CP5`
demonstrates the constraint: publishing it must be rejected.

## Tests

```bash
cd backend
npm test                    # 24 unit tests
npm run test:integration    # 11 API tests vs in-memory MongoDB replica set
cd ../frontend && npm run build
```

## Business rules (summary)

- **Time:** Asia/Pakistan (UTC+5), minute precision, stored as UTC Dates,
  displayed in PKT. All state logic uses the **stored festival clock**,
  never real time. The clock only advances to a strictly later date-time.
- **Festival:** title, first date, 3 consecutive days. Event closing must be
  strictly before 00:00 PKT on the first festival date. Changes that would
  invalidate existing events are rejected. **First publication permanently
  locks festival dates.**
- **Events:** unique immutable code (`^[A-Z0-9]+$`), non-blank
  title/description, Workshop|Competition, capacity 1–22, fee 0–6500 PKR,
  opening < closing, new = Draft. Owner-only edit/publish/unpublish;
  publish/unpublish only while `clock < opening`; after opening only title
  and description are editable; drafts fully reschedulable.
- **State computed, not stored:** Upcoming `clock < opening`; Open
  `opening <= clock < closing`; Closed `clock >= closing`.
- **Assigned constraint:** among published Competitions with the same fee,
  at most 2 registration windows overlap at any instant, whole calendar
  including future windows. Half-open `[opening, closing)` — touching
  windows do not overlap; workshops exempt. Sweep-line (ends before starts)
  enforced on Publish and on time/fee/format edits of published
  competitions, inside a MongoDB transaction with a common-document write
  so concurrent publishes cannot both commit a violation. Unpublish
  releases the slot immediately. Rejections change nothing and show a
  clear reason.
- **Catalog:** default order Open, Closed, Upcoming; within a state closing
  ascending, then code ascending as text. Fee/closing sorts replace state
  grouping, ties by code. Title search trimmed case-insensitive substring,
  total count before pagination, 6 per page, filter changes reset page 1.
  Drafts never appear in public lists, search, or Home counts.
- **Roles:** participant self-register (name, email, password, university,
  division A/B/C); organizer/judge admin-created; admin seeded. Emails
  trimmed, lower-cased, unique across roles. Backend authorization on every
  restricted route and record.

## API summary

JSON everywhere; errors as `{ "error": { "code", "message" } }`.
JWT in an `httpOnly` cookie; Bearer token also accepted.

`POST /api/auth/register|login|logout`, `GET /api/auth/me`,
`GET /api/festival`, `GET /api/events`, `GET /api/events/:code`,
`GET /api/participant/dashboard`, `PATCH /api/participant/profile`,
`GET /api/organizer/dashboard`, `GET|POST /api/organizer/events`,
`PATCH /api/organizer/events/:code`,
`POST /api/organizer/events/:code/publish|unpublish`,
`GET /api/admin/dashboard`, `PATCH /api/admin/festival`,
`POST /api/admin/festival/advance-clock`,
`GET|POST /api/admin/users`, `GET /api/health`.

## Deploy and push

Full steps in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Final git commands
(private repo, branch `main`):

```bash
git init -b main
git add .
git status   # confirm: no .env, no node_modules
git commit -m "University Technology Festival P32 MERN app"
git remote add origin https://github.com/<your-username>/<your-private-repo>.git
git push -u origin main
git rev-parse HEAD
```

## Test Accounts

Admin Email: admin@festival.test
Admin Password: Admin@P32Festival

Organizer 1 Email: org1@festival.test
Organizer 1 Password: Org1@P32Festival

Organizer 2 Email: org2@festival.test
Organizer 2 Password: Org2@P32Festival

Participant Email: participant@festival.test
Participant Password: Participant@P32Festival
