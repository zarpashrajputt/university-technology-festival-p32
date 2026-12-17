# Deployment — University Technology Festival (P32)

Target: **MongoDB Atlas** (database) + **Render or Railway** (backend API,
HTTPS) + **Vercel or Netlify** (React frontend, HTTPS). No secrets in the
repo: every credential below is set in the host's environment variables or
in a local `.env` file that `.gitignore` excludes.

Order matters: database → seed → backend → frontend → set backend CORS to
the frontend origin → smoke test.

## 1. MongoDB Atlas

1. Create a free Atlas cluster (M0). Choose a region close to your users.
2. **Database Access:** create a database user with a strong password,
   role `readWrite` on your database (for example `festival_p32`).
3. **Network Access:** add `0.0.0.0/0` (Render/Railway outbound IPs change;
   the database user password is the protection). If your host gives you
   static outbound IPs, allowlist those instead.
4. **Connect → Drivers:** copy the connection string and put your database
   name in it, for example:
   `mongodb+srv://<user>:<password>@<cluster>/festival_p32?retryWrites=true&w=majority`
   URL-encode special characters in the password.
5. Atlas clusters are replica sets, so the API's MongoDB transactions
   (used by the same-fee competition constraint) work in production.

## 2. Push the code to a private GitHub repo

From the project root (the folder containing `backend/`, `frontend/`,
`README.md`):

```bash
git init -b main
git add .
git status
```

Check `git status` carefully: **no `.env` file and no `node_modules/` may
be listed** (`.gitignore` already excludes them; only `.env.example`
placeholders are committed). Then:

```bash
git commit -m "University Technology Festival P32 MERN app"
git remote add origin https://github.com/<your-username>/<your-private-repo>.git
git push -u origin main
git rev-parse HEAD
```

Create the GitHub repository as **Private** before pushing. Keep the commit
ID from `git rev-parse HEAD` for your submission. Later changes:

```bash
git add .
git commit -m "Describe the change"
git push
git rev-parse HEAD
```

## 3. Seed the production database (from your own machine)

In `backend/`, copy `.env.example` to `.env` and fill in real values:
`MONGODB_URI` (Atlas), `JWT_SECRET` (long random), and every `SEED_*`
email/password. Choose strong seed passwords; you will share them privately
with the grader, never commit them.

```bash
cd backend
npm install
npm run seed
```

Expected output: festival 20–22 Jan 2027, clock 5 Jan 2027 12:00 PKT
(15 days before the festival), admin + 2 organizers (+ judge if configured),
8 published events covering Workshop/Competition and Upcoming/Open/Closed,
and draft `CP5` whose Publish must be rejected by the overlap rule.
Passwords are not printed.

The seed refuses to overwrite existing data. To wipe and re-seed a demo
database, set `SEED_RESET=true` in `.env` and run it again — this deletes
all users, events and festival configuration, so never do it on data you
need.

## 4. Backend on Render (or Railway)

### Render

Option A — Blueprint: Render Dashboard → **New → Blueprint** → select the
repo. `render.yaml` in the repo root configures the service
(root directory `backend`, build `npm ci`, start `npm start`, health check
`/api/health`). Fill in the prompted env vars.

Option B — Manual Web Service:

- **Root Directory:** `backend`
- **Build Command:** `npm ci`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`

Environment variables (Render sets `PORT` itself — do not set it):

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | Atlas connection string |
| `JWT_SECRET` | Long random secret (at least 32 characters) |
| `JWT_EXPIRES_IN` | `7d` |
| `CLIENT_ORIGIN` | Frontend origin, set in step 6 (start with `http://localhost:5173`) |

Deploy, then open `https://<your-service>.onrender.com/api/health` — it must
return `{"status":"ok",...}` over HTTPS. Also check
`https://<your-service>.onrender.com/api/festival` returns the seeded
festival JSON. Render's free tier sleeps when idle; the first request after
sleep can take about a minute. Open the site a few minutes before any
grading window. Keep the service at **one instance**.

### Railway (alternative)

New Project → Deploy from GitHub repo → set **Root Directory** to `backend`
(`backend/railway.json` supplies build/start/health-check settings). Add the
same environment variables as above, generate a public domain under
Settings → Networking, and verify `/api/health` over HTTPS.

## 5. Frontend on Vercel (or Netlify)

### Vercel

Import the repo with:

- **Root Directory:** `frontend`
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`

Environment variable:

| Variable | Value |
| --- | --- |
| `VITE_API_BASE_URL` | Backend origin, e.g. `https://<your-service>.onrender.com` — no trailing slash, no `/api` |

`frontend/vercel.json` rewrites every route to `index.html`, so direct URLs
like `/organizer/events` and refresh preserve the current view. Vite bakes
`VITE_API_BASE_URL` in at build time: if you change it, redeploy.

### Netlify (alternative)

Import the repo with **Base directory** `frontend`, **Build command**
`npm run build`, **Publish directory** `frontend/dist`, and the same
`VITE_API_BASE_URL`. `frontend/public/_redirects` provides the SPA fallback.

## 6. Connect CORS and verify HTTPS end to end

1. In Render/Railway, set `CLIENT_ORIGIN` to the exact frontend origin
   (for example `https://university-technology-festival-p32.vercel.app`,
   no trailing slash). Redeploy/restart the backend.
2. Open the frontend URL in a private/incognito window. It must load over
   HTTPS with no certificate warning, and Home must show the seeded
   festival, P32, the stored clock and 8 published events.
3. Sign in as admin and as an organizer. If sign-in succeeds but the next
   page says you are signed out, the auth cookie is being blocked: confirm
   both sites are HTTPS, `NODE_ENV=production` on the backend, and
   `CLIENT_ORIGIN` matches the frontend origin exactly.
4. Refresh on `/events`, `/admin` and an event details URL — the same view
   must reload (SPA fallback working).
5. Run `docs/MANUAL_TEST_CHECKLIST.md` against the live site, at minimum:
   Home totals/next-3, catalog search/filter/sort/pagination, draft CP5
   publish rejection, touching-window publish, locked festival dates,
   direct-URL access while signed out, judge identity-only access.
6. **Do not advance the festival clock before submitting** unless the
   grader asks; the seeded clock (5 Jan 2027) is what makes the seeded
   Upcoming/Open/Closed states correct.

## 7. Submit privately

Share through your course's private submission channel only:

- Live frontend URL (HTTPS)
- Private repository URL and commit ID (`git rev-parse HEAD`)
- Admin and both organizer emails and passwords (and judge, if seeded)

Never put passwords in the repo, README, or a public issue/PR.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Home shows "Cannot reach the server" | `VITE_API_BASE_URL` wrong or frontend not redeployed after changing it |
| CORS error in browser console | `CLIENT_ORIGIN` does not exactly match the frontend origin |
| Sign-in works, then immediately signed out | Backend not HTTPS, `NODE_ENV` not `production`, or cookie blocked cross-site |
| Refresh on `/admin` returns 404 | SPA fallback missing — check `frontend/vercel.json` (Vercel) or `public/_redirects` (Netlify) deployed |
| `/api/festival` returns `FESTIVAL_NOT_CONFIGURED` | Seed has not run against this database |
| Seed refuses to run | Data exists already; use `SEED_RESET=true` only for a demo database |
| First request very slow | Free-tier backend waking from sleep; warm it up before grading |
