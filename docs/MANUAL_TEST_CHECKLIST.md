# Manual Test Checklist — University Technology Festival (P32)

Run against the live HTTPS site in a private/incognito window.
**[auto]** = also covered by `npm test` / `npm run test:integration` in
`backend/`; still spot-check in the UI.

Seeded starting point: festival 20–22 Jan 2027, clock 5 Jan 2027 12:00 PKT,
8 published events — Closed: WS1, CP2 · Open: CP1, WS2 ·
Upcoming: CP4, CP3, CP6, WS3 — plus draft CP5. Do the clock-advance rows
last, or re-seed afterwards (`SEED_RESET=true npm run seed` on a demo DB).

## Home and catalog

- [ ] Home shows festival title, dates 2027-01-20/21/22, profile ID P32, clock 2027-01-05 12:00 PKT, total published events = 8. **[auto]**
- [ ] Home next-3 closing after the clock are WS2, CP1, CP4 in that order, each linking to Event Details. **[auto]**
- [ ] Buttons Browse Events, Register, Sign In are present while signed out.
- [ ] Events: 8 results, 6 on page 1, 2 on page 2, total count shown before pagination. **[auto]**
- [ ] Default order groups Open, then Closed, then Upcoming (closing, then code inside each state). **[auto]**
- [ ] Search `  hackathon ` (spaces, lowercase) finds only CP1; search with no match shows the empty state. **[auto]**
- [ ] Format filter Workshop → 3 results; state filter Open → CP1, WS2; combined filters agree. **[auto]**
- [ ] Sort Fee ascending/descending and Closing ascending/descending replace state grouping; ties by code ascending. **[auto]**
- [ ] Changing any filter/sort while on page 2 returns to page 1. Clear Filters restores all 8.
- [ ] Each result shows code, title, format, fee, closing time, state.
- [ ] Event Details shows all public fields, organizer name, registration state.

## Accounts and roles

- [ ] Register a participant (name, email, password, university, division) — lands on Participant Dashboard. **[auto]**
- [ ] Register again with same email in different case/spaces — rejected, no second account. **[auto]**
- [ ] Participant Dashboard shows personal details and Open events CP1, WS2. **[auto]**
- [ ] My Profile: edit name and university succeeds; email/division/role are read-only. **[auto]**
- [ ] Sign In with wrong password — clear error, still signed out.
- [ ] Judge signs in — identity shown, no organizer/admin/participant links; direct URLs `/admin`, `/organizer`, `/participant` show Access Denied and API returns 403. **[auto]**
- [ ] Signed out, open `/admin`, `/organizer/events`, `/participant`, `/profile` by direct URL — redirected to Sign In; after signing in with the right role you return to that view. **[auto backend]**
- [ ] Admin → Users: search by name/email and role filter work; Create User makes organizer/judge; duplicate email rejected; admin/participant cannot be created there. **[auto]**
- [ ] Menus: Home/Events always; role links only for that role; Sign Out returns to signed-out menus.

## Drafts and ownership

- [ ] Draft CP5 is absent from Events, search and Home counts. **[auto]**
- [ ] `/events/CP5` as anonymous, participant, judge, Organizer Two — not found; as Organizer One (owner) and admin — visible. **[auto]**
- [ ] Organizer Two cannot Edit/Publish/Unpublish Organizer One's events (403, nothing changes). **[auto]**
- [ ] Create Event starts as Draft; invalid code/capacity/fee/window values are rejected with clear reasons. **[auto]**
- [ ] Code cannot be changed by Save. **[auto]**

## Assigned constraint (max 2 overlapping published same-fee competitions)

- [ ] CP1 + CP2 (both PKR 2000) overlap and are both published — allowed. **[auto]**
- [ ] As Organizer One, Publish draft CP5 (PKR 2000) — **rejected** with the overlap reason; CP5 stays Draft, Home total stays 8. **[auto]**
- [ ] CP3 opens exactly when CP1 closes and is published — touching windows allowed. **[auto]**
- [ ] Create a PKR 2000 competition opening one minute before CP1's closing while CP1+CP2 overlap — Publish rejected. **[auto]**
- [ ] Same window at a different fee publishes; a Workshop at PKR 2000 in the same window publishes. **[auto]**
- [ ] Edit a published competition's fee/time/format into a third overlap — rejected, stored record unchanged after refresh. **[auto]**
- [ ] Unpublish one overlapping competition — the previously rejected Publish/Edit now succeeds; republish the first and it is rejected again. **[auto]**
- [ ] Future windows count: a third overlap far after the clock is still rejected. **[auto]**

## Festival, clock, locking (do these last)

- [ ] Admin Dashboard shows clock, account totals by role, event totals Draft 1 / Upcoming 4 / Open 2 / Closed 2. **[auto]**
- [ ] Organizer Dashboard counts match that organizer's events incl. Draft, and shows the clock. **[auto]**
- [ ] Change first festival date — rejected: dates permanently locked after first publication. **[auto]**
- [ ] Advance Clock to the same or an earlier time — rejected, clock unchanged. **[auto]**
- [ ] Advance Clock to exactly CP1's opening is already passed; instead advance to WS2's closing (7 Jan 12:00 PKT): WS2 becomes Closed everywhere after refresh.
- [ ] Advance Clock in one jump past every closing (e.g. 14 Jan 2027): all 8 published events Closed, Home next-3 empty, organizer/admin totals agree. **[auto]**
- [ ] After an event opens, editing title/description succeeds; fee/capacity/format/opening/closing edits are rejected unchanged; Publish/Unpublish are rejected. **[auto]**
- [ ] State boundaries: clock = opening → Open; clock = closing → Closed. **[auto]**

## Views, refresh, mobile, deployment

- [ ] All 11 views load by direct URL and refresh preserves the current view (SPA fallback).
- [ ] Headings match screen names; exact labels Register, Sign In, Sign Out, Create Event, Save, Publish, Unpublish, Create User, Advance Clock.
- [ ] Mobile width: menus wrap, cards stack, no horizontal scrolling, forms usable.
- [ ] Live frontend and backend are HTTPS; `/api/health` on the backend returns ok.
- [ ] Repo is private, pushed to `main`, and contains no `.env` or secrets (`git status` clean of them).
- [ ] Clock restored to the seeded value before submission (re-seed demo DB if you advanced it).

## Task 2 — entries, teams, waiting list, notifications

Seeded open events for Task 2: WS2 (Workshop) and CP1 (Competition) are Open
at the seed clock. Leave a workshop and a competition open for grading.

- [ ] Participant requests a WS2 place — confirmed, My Entries shows ID,
  roster, submitted/confirmed times, allowance drops from 4. **[auto]**
- [ ] Fill a capacity-1 workshop; waiting requests from divisions B, C, A
  queue as A, C, B (request sequence breaks same-minute ties). **[auto]**
- [ ] Duplicate active entry for the same event is rejected, nothing changes. **[auto]**
- [ ] Participant with 4 confirmations requesting an event with a vacancy is
  declined; joining a full event's waiting list is allowed. **[auto]**
- [ ] Blocked waiting entry keeps its position, is skipped for the next
  eligible entry, and organizer view names every blocking member. **[auto]**
- [ ] Withdrawal promotes across open events, smallest capacity first, then
  event code; promotion keeps entry ID and submission time. **[auto]**
- [ ] Team: form for CP1, invite by email, duplicate pending invite rejected,
  accept expires other invitations for CP1, decline/revoke notify correctly. **[auto]**
- [ ] Captain cannot leave before transferring leadership; members can leave
  while unlocked; submit needs 3–5 accepted members, captain only. **[auto]**
- [ ] Confirmed/waiting entry locks roster and expires pending invitations;
  withdrawal unlocks; repeat withdrawal has no effect and sends no notice. **[auto]**
- [ ] Owner withdrawal without a reason is rejected; with a reason the
  entrants are notified with that reason. **[auto]**
- [ ] Notifications: one dated notice per recipient per change, unread count
  in nav, mark-as-read persists after refresh/sign-in. **[auto]**
- [ ] Advance Clock across several closing times (do last): waiting entries
  and invitations expire, waiting teams unlock, confirmations stand. **[auto]**
- [ ] Simultaneous requests for the last place: exactly one confirmed. **[auto]**
