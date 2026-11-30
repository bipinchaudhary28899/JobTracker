# CareerQuest

A personal, multi-student job-search tracker with a LeetCode-style contribution heatmap.
Each student signs up, tracks applications, career portals and daily job-search activity,
and keeps a daily streak going. Built with Next.js 16 (App Router), Node.js and PostgreSQL.

## What works (Phase 1, plus a first Analytics page)

- **Accounts:** email/password sign-up and sign-in, and Google sign-in once OAuth keys are set.
  Sessions are signed, httpOnly cookies. Every page and server action re-checks the session.
- **Multi-tenant isolation in the database:**
  - Every table has `user_id`.
  - Postgres **row-level security** is enabled and forced on all of them.
  - The app connects as the restricted `careerquest_app` role. Each request runs in a transaction
    that sets `app.user_id`, so a student can only read or write their own rows, even if the app
    code has a bug.
  - A trigger also blocks links to another student's portal, resume or application.
- **Dashboard:**
  - 8 stat cards with month-over-month comparison.
  - A full-year contribution heatmap:
    - hover for the day's breakdown
    - click for the day's timeline
    - year switcher
  - Current / longest streak and active days, with motivational messages.
  - Weekly and monthly goal progress, pipeline, follow-ups and recent activity.
- **Applications:**
  - Add / edit / delete with a modal; only company and title are required.
  - Table and Kanban board views (drag cards between columns).
  - Search, filters (status, platform, work mode, level, date range) and sorting.
  - Quick status changes.
  - Every status change is stored in `status_events`, so metrics count "ever reached an interview".
- **Career portals:**
  - 30 tech job boards and company career pages preloaded per student; add your own.
  - **Open** opens the portal and logs a visit.
  - Shows visits, jobs found, applications, callbacks, interviews, offers and callback rate.
  - No browsing is tracked automatically.
- **Activity log:**
  - Log explored portals, searches, saved jobs, follow-ups, outreach, assessments, interviews,
    prep and resume updates.
  - Adding an application or completing an interview logs an activity automatically.
  - Everything feeds the heatmap.
- **Analytics:**
  - Weekly applications vs. responses.
  - Funnel with stage conversion.
  - Status donut.
  - Platform performance.
  - Callback rate by role and by tech stack.
- **Settings:** goals, time zone, which activity types count toward the streak, resume versions.

### Metric definitions

| Metric | Definition |
|---|---|
| Total applications | Applications with a submitted status (excludes Interested / Saved) |
| Response rate | Submitted applications that ever got a recruiter response (contacted, OA, interview, offer or rejection) ÷ submitted applications, excluding Withdrawn |
| Interviews | Submitted applications that ever reached Interview Scheduled / Completed / Offer |
| Callbacks | Ever reached Recruiter Contacted or later (rejections excluded) |
| Heatmap contribution | 1 per logged activity; applications and saved jobs count per job |
| Heatmap levels | 0 = none, 1 = 1, 2 = 2–3, 3 = 4–6, 4 = 7+ |

## Run it locally

You need Node 20+ and PostgreSQL 15+.

```bash
npm install
createdb careerquest
psql -d postgres -c "create role careerquest_app login password 'choose-a-password' nosuperuser nobypassrls;"
cp .env.example .env.local   # fill in DATABASE_URL, DATABASE_ADMIN_URL, SESSION_SECRET
npm run db:migrate
npm run db:seed              # optional demo data
npm run dev -- --port 3100
```

### Demo students (local only, created by `npm run db:seed`)

| Student | Email | Password |
|---|---|---|
| Aarav Sharma (about 10 months of history) | `aarav@demo.careerquest.dev` | `CareerQuest#2026` |
| Priya Nair (about 4 months) | `priya@demo.careerquest.dev` | `CareerQuest#2026` |

Set `SEED_PASSWORD` to use a different password. Re-running the seed resets both demo students.

### Google sign-in

1. Create an OAuth client (type Web) in Google Cloud.
2. Add the redirect URI `http://localhost:3100/api/auth/google/callback`.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env.local`.

## Project layout

```
db/migrations/         SQL schema, row-level security policies, triggers, auth functions
scripts/               migrate + seed
src/proxy.ts           optimistic auth redirect (Next 16's renamed middleware)
src/db/                Drizzle schema + withUser() tenant-scoped transactions
src/lib/auth/          sessions, sign-up / sign-in actions
src/lib/data.ts        read-side data access layer (all queries scoped by RLS)
src/lib/actions.ts     server actions (validated with Zod)
src/app/(auth)/        login, signup
src/app/(app)/         dashboard, applications, portals, activity, analytics, settings
src/components/        heatmap, applications table/board, portals, dialogs, charts
```

## Next phases

- **Phase 2:** interview rounds per application (DSA, LLD, HLD, HM, HR) with questions, difficulty and
  feedback; richer engineering analytics (OA rate, salary bands vs. interviews).
- **Phase 3:** reminders and notification centre, calendar, CSV import/export, backup/restore.
- **Phase 4:** an optional, opt-in browser extension for logging portal visits.
