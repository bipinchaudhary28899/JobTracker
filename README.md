# JobTracker

**Manifest Your Next Job.**

A personal, multi-student job-search tracker with a LeetCode-style contribution heatmap.
Each student signs up, tracks applications, career portals and daily job-search activity,
and keeps a daily streak going. It works for any kind of job: every student picks a
**career track** (Software Engineering, Data & Analytics, Design, Product, Marketing,
Sales, Finance, Operations/HR, or General). The track drives:
- suggested roles and skills;
- interview round types;
- the preset job portals.

Built with Next.js 16 (App Router), Node.js and PostgreSQL. Two companions talk to the same backend:
- an **Android app** in React Native/Expo (`mobile/`, see [mobile/README.md](mobile/README.md));
- an optional **Chrome extension** (`extension/`, see [extension/README.md](extension/README.md)).

Signed-in students can download both from **Settings**. The APK is a GitHub release asset
(`https://github.com/bipinchaudhary28899/JobTracker/releases/latest/download/jobtracker.apk`); the extension is
`/downloads/jobtracker-extension.zip`.

## What works (Phases 1 to 4)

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
- **Profile** (`/profile`, and on top of the Android Profile tab):
  - Headline, job-search status, current role, experience, current / expected CTC, notice period,
    locations, work modes, skills, a summary, and LinkedIn / GitHub / portfolio / resume links.
  - An **application kit**: the facts forms keep asking for, each one tap to copy (or copy all).
  - **Saved answers**: write the answers you keep retyping ("Why are you looking for a change?")
    once and copy them into any form. Suggested starter questions included.
  - Search stats (applications, companies, response rate, interviews, offers, streak), the
    platforms you apply on most, and a completeness bar with the next thing worth adding.
  - Links only accept http(s); `linkedin.com/in/you` gets its `https://` added.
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
- **Interview pipeline:**
  - Click any application to open its detail panel, with Overview, Interviews and Timeline tabs.
  - Log any number of rounds per application: recruiter screen, OA, DSA, machine coding, LLD,
    HLD / system design, technical, hiring manager, HR.
  - Each round records date and time, outcome, difficulty, topics, questions asked,
    performance notes, feedback and next steps.
  - Rounds move the application forward in the pipeline, never backward.
  - Completing a round logs an interview / assessment activity on the heatmap.
- **Analytics:**
  - Date range (30 days to all time) and day / week / month trend.
  - Funnel: tracked, applied, recruiter contact, OA, technical round, offer.
  - KPIs: response rate, OA rate, technical-interview rate, interview → offer, offers.
  - "Your questions, answered":
    - best platform for interview calls
    - backend vs full stack
    - share of applications reaching an OA
  - Breakdowns:
    - platform performance
    - role family
    - salary band vs interviews
    - most responsive companies
    - tech stack demand
    - round pass rates and topics tested
  - Weekly activity report vs last week.
  - "Why am I not getting shortlisted?" checks 13 factors (timing, skills, resume, referrals, distance, pay and
    more) against your own callbacks. Records are validated first, and a factor is only called likely when luck
    is an improbable explanation. The logic is in `src/lib/shortlist.ts`; run its tests with `npm test`.
  - "How are LinkedIn and Naukri affecting my search?" has a card per platform: its callbacks against everywhere
    else, what helped or hurt there, and what to do next (`src/lib/platforms.ts`).
  - How often people find you: LinkedIn's profile viewers, search appearances and post impressions, and Naukri's
    search appearances and recruiter actions. Only those sites know them, so the student or their AI agent adds
    them about once a week. Each card shows the change and what was done in between; after four weekly LinkedIn
    entries, busy weeks are compared with quiet ones (`src/lib/visibility.ts`).
- **Salary (`/salary`):** current and expected CTC (kept in the profile), each application's negotiation step by
  step (asked, offered, accepted or declined, with fixed pay and joining bonus), and benchmarks the student looked
  up, each with its source and date. One chart compares them with the pay posted on tracked jobs. The rules are in
  `src/lib/salary.ts` (copied to `mobile/src/salary.ts` for the Android app). AI agents use `get_salary`, `log_salary_talk` and `save_salary_benchmark`.
- **LinkedIn analysis (`/linkedin`):** how each of the student's own posts did, which themes, times, lengths, pictures, hashtags
  and tones went with more impressions, and the best and weakest with likely reasons. JobTracker never opens
  LinkedIn: an AI agent copies the numbers in with `save_linkedin_posts` and `save_linkedin_findings`
  (`get_linkedin_posts` reads them back), or `npm run import:linkedin` loads a file. The rules are in `src/lib/linkedin.ts`
  (copied to `mobile/src/linkedin.ts` for the Android app). Post drafts were part of this page for a few days in December
  2026: nothing shows or saves them now, but the ones already stored stay in `linkedin_drafts` and in backups, without
  their pictures.
- **Engineering goals:** weekly targets for applications, portals explored, recruiter interactions,
  coding assessments and interview prep, shown on the dashboard and in analytics.
- **Settings:** career track (with "add suggested portals"), goals, time zone, which activity types
  count toward the streak, resume versions, reminders, data (export, backup, restore) and a note on
  the optional browser extension.
- **Smart reminders and inbox:**
  - A bell in the sidebar and the mobile header shows the unread count and opens a list grouped into
    Overdue / Today / Upcoming. Each item can be marked read, snoozed for a day or dismissed, and
    "Mark all read" clears the count. Clicking an item opens that application's detail panel
    (`/applications?open=<id>`).
  - `/notifications` is the full inbox, with an All / Unread filter.
  - Reminder kinds: follow-up due, upcoming interview, pending assessment, no response after N days,
    and the daily goal. Each can be turned off in Settings → Reminders (see
    [How reminders are computed](#how-reminders-are-computed)).
  - Default follow-up: when an application becomes Applied without a follow-up date, the follow-up is
    set to the date applied + N days (7 by default, 0 turns it off).
- **Calendar (`/calendar`):**
  - Month grid (Monday first) with interviews and other rounds (timed), assessments, follow-ups and the
    number of applications sent each day. Kinds can be toggled from the legend.
  - Agenda for the selected day or its week. Clicking an event opens the application.
  - **Download .ics** exports upcoming interviews / assessments (1-hour events with a 30-minute alarm)
    and follow-ups (all-day) for the next year, for import into Google or Apple Calendar.
- **CSV export and import:**
  - Applications page → Export: the current view (same search, filters and sort as the screen) or all
    applications, plus a blank import template. Settings → Data also exports the activity log and
    career portals. Portal passwords and their ciphertext are never exported.
  - Analytics → Export CSV: KPIs, funnel, trend and platform performance for the selected range, one
    file per section or everything in one file.
  - Applications → Import: upload a CSV, check the automatically detected column mapping (each field
    can be changed), preview the first rows and see per-row errors and notes. Rows that match an
    existing application (same company, title, date applied and job URL) are skipped. Imported rows get
    status history and an "applied" activity on their real dates. Up to 2,000 rows / 1 MB per file.
  - A CSV exported from JobTracker imports back cleanly (all columns map automatically).
- **Backup and restore (Settings → Data):**
  - Download backup: one JSON file with everything the student saved: settings and reminder
    preferences, portals (login email, username and sign-in method, never the password), applications,
    interview rounds, status history, activities, reminder state, job profile, salary notes,
    experiments, contacts, referrals, openings, daily tasks, and resumes with their PDFs, LaTeX and
    versions. Refer links and shared cards aren't in it. Each different PDF and text is stored once,
    under its hash. The file is streamed, since Vercel allows 4.5 MB for a complete response.
  - Restore: the file is validated (Zod) in the browser and again on the server, a summary is shown, and
    after confirmation the account goes **back to how it was** when the backup was made. The data comes
    first, in one transaction (if anything fails nothing changes). The PDFs follow in requests of about
    3 MB, which can be sent again if the connection drops.
  - Rows that are still there are changed in place, so portals keep their saved passwords (with the address and
    login they belong to). Portals, resumes, applications and rounds are recognised by what they say when their id
    changed. Whatever an older file doesn't have (resume files, contacts or openings, for example) stays as it is.
    The screen warns when a file is from another account: it replaces everything it has a section for, under new
    ids, with every reference (and reminder key) remapped.
  - The website compresses what it sends. The app doesn't, so it points to the website when the data besides
    the PDFs, or a single PDF, is over 4.3 MB as text (about 3.2 MB for a PDF). A resume keeps its current PDF
    until the one from the backup can be sent.
  - `test/backup.test.ts` fails when a migration adds a table or column that is neither in the backup
    nor left out on purpose.
- **Saved portal logins:**
  - Each portal can store a login email or username, a sign-in method and a password.
  - Passwords are encrypted in the app with AES-256-GCM, using `CREDENTIALS_KEY`, before they are stored.
  - Each ciphertext is bound to its student and portal row.
  - Passwords are decrypted only when the owner clicks reveal or copy, or when the Chrome extension
    fills the portal's own sign-in page (below). They are never sent to the mobile app or to AI agents.
  - Losing `CREDENTIALS_KEY` makes stored passwords unreadable.
  - **Fill from the extension** (`POST /api/v1/portals/autofill`, migration 019): the extension sends the
    tab's address (origin and path, no query) and gets back the one login whose portal link or
    sign-in page is on that same site. Nothing else is ever listed or returned. It needs a session
    token (the extension's or the app's; AI agent keys are refused), allows https pages only (plain
    http only on this computer), is rate-limited (60 fills and 240 checks an hour), answers with
    `Cache-Control: no-store`, and records a `portal_login_filled` event in the security log.
    `{ check: true }` answers whether there is a login without decrypting the password.
  - **Sign-in page:** a portal whose account lives on another site (a careers page on the company
    domain, the account on Workday) can store that site in the Saved login dialog. The extension
    fills the login only there or on the portal link's site.
  - **Save on sign-up** (`POST /api/v1/portals/autofill/save`): on a create-account form the extension
    generates a password, saves it encrypted to the portal for that site and fills it in. The portal
    is picked like everywhere else (one portal per company): the one on this site, else the same
    company by name or job board link, else a new portal. A saved password is replaced only after
    the student confirms. Recorded as `portal_password_saved`.
  - The portals page marks portals with a saved password (key icon) and can filter to them.
- **Mobile API (`/api/v1`):**
  - Bearer-token REST endpoints: auth, me (including account deletion), dashboard, applications
    (CRUD + status), interview rounds, activities, day detail, portals and portal visits, and since
    Phase 3 notifications, calendar, reminder settings and CSV export (see
    [Mobile API: Phase 3 endpoints](#mobile-api-phase-3-endpoints)).
  - They reuse the same validated server logic and row-level security as the web app.

### Metric definitions

| Metric | Definition |
|---|---|
| Total applications | Applications with a submitted status (excludes Interested / Saved) |
| Response rate | Submitted applications that ever got a recruiter response (contacted, OA, interview, offer or rejection) ÷ submitted applications, excluding Withdrawn |
| Interviews | Submitted applications that ever reached Interview Scheduled / Completed / Offer |
| Callbacks | Ever reached Recruiter Contacted or later (rejections excluded) |
| Heatmap contribution | 1 per logged activity; applications and saved jobs count per job |
| Heatmap levels | 0 = none, 1 = 1, 2 = 2–3, 3 = 4–6, 4 = 7+ |
| OA rate | Submitted applications that reached Online Assessment or have an OA round ÷ submitted |
| Technical interviews | Submitted applications with a DSA / machine coding / LLD / HLD / technical round, or that reached an interview ÷ submitted |
| Round pass rate | Passed ÷ (passed + not cleared); scheduled and awaiting-result rounds are excluded |

### How reminders are computed

Nothing is scheduled and nothing is emailed. Every time the bell, the inbox or
`GET /api/v1/notifications` is loaded, `src/lib/reminders.ts` works out the current reminders from the
student's data, in their time zone:

| Kind | Shows when | Group | Key |
|---|---|---|---|
| `follow_up` | `next_follow_up` is on or before tomorrow and the application isn't Rejected / Withdrawn / No Response | overdue / today / upcoming (tomorrow) | `follow_up:<application id>:<date>` |
| `interview` | a non-assessment round with outcome `scheduled` in the next 48 hours, or in the last 2 days with no outcome recorded | by the round's local date | `interview:<round id>:<UTC time>` |
| `assessment` | an assessment round (online assessment, take-home) still `scheduled`, due within 7 days or without a date; or an application in Online Assessment for up to 30 days with no pending assessment round | by the due date (today when undated) | `assessment:round:<round id>:<time>` / `assessment:app:<application id>:<date>` |
| `no_response` | status Applied or Resume Viewed with no status change for N days (default 14), shown for 30 days after crossing N; skipped when a follow-up reminder already covers the application | overdue / today | `no_response:<application id>:<last status change date>` |
| `daily_goal` | today's counted contributions are below the daily goal (default 3) | today | `daily_goal:<date>` |

- Date-only reminders are due (`dueAt`) at the student's reminder time (default 19:00) on that day;
  interviews and dated assessments are due at their scheduled time.
- What the student did with a reminder is stored in `notification_states (user_id, key, read_at,
  dismissed_at, snoozed_until)`. Because keys contain the date or time, a new follow-up date or a
  rescheduled round produces a new, unread reminder. Dismissed items stay hidden; snoozed items come
  back unread after a day.
- Settings (columns on `users`): `remind_follow_ups`, `remind_interviews`, `remind_assessments`,
  `remind_no_response`, `no_response_days`, `remind_daily_goal`, `daily_goal`, `daily_reminder_time`,
  `default_follow_up_days`. The monthly activity goal already existed (`monthly_activity_goal`) and is
  shown on the dashboard next to the weekly goal.

### Mobile API: Phase 3 endpoints

All take `Authorization: Bearer <token>` from `POST /api/v1/auth/login`.

| Method and path | Request | Response |
|---|---|---|
| `GET /api/v1/notifications` | | `{ unread, items: [{ key, kind, title, body, dueAt, group, applicationId, read }] }` (dismissed and snoozed items left out) |
| `POST /api/v1/notifications` | `{ action: "read" \| "dismiss" \| "snooze", keys: string[] }` or `{ action: "read_all" }` | `{ ok: true }` |
| `GET /api/v1/calendar?from=YYYY-MM-DD&to=YYYY-MM-DD` | defaults to the current month; at most 400 days | `{ events: [{ id, kind: "interview" \| "assessment" \| "follow_up" \| "applied", date, at, title, subtitle, applicationId, status }] }` |
| `GET /api/v1/settings` | | `{ reminders: { followUps, interviews, assessments, noResponse, noResponseDays, dailyGoal, dailyGoalCount, dailyReminderTime, defaultFollowUpDays } }` |
| `PATCH /api/v1/settings` | `{ reminders: { ...any subset } }` | same as GET (422 with `fieldErrors` when invalid) |
| `GET /api/v1/profile` | | `{ user, profile, updatedAt, stats, platforms }` (profile fields are empty until first saved) |
| `PATCH /api/v1/profile` | `{ profile: { ...any subset }, name? }`; lists may be arrays or comma-separated strings | same as GET (422 with `fieldErrors` when invalid) |
| `GET /api/v1/export/applications` | | `text/csv` attachment, same columns as the web export |
| `PATCH /api/v1/applications/:id` | any subset of application fields; `null` clears one (e.g. `{ "nextFollowUp": null }`); `{ status }` alone is the quick status change | `{ ok: true, id }` |
| `DELETE /api/v1/applications/:id` | | `{ ok: true }` |
| `GET /api/v1/salary` | | `{ today, current, expected, talks, apps, benchmarks }` (types in `src/lib/salary.ts`); change `current` and `expected` with `PATCH /api/v1/profile` |
| `POST /api/v1/salary/talks`, `PATCH` and `DELETE /api/v1/salary/talks/:id` | `{ applicationId, kind, day, ctc?, fixed?, joining?, note?, markOffer? }`; PATCH replaces the whole step | `{ ok: true, id }` (422 with `error` and `fieldErrors` when invalid) |
| `POST /api/v1/salary/benchmarks`, `PATCH` and `DELETE /api/v1/salary/benchmarks/:id` | `{ role, company?, location?, experience?, low?, typical?, high?, source, sourceUrl?, checkedOn }`; PATCH replaces the whole benchmark | same |
| `GET /api/v1/linkedin` | | `{ today, posts, report }` (types in `src/lib/linkedin.ts`), and an empty `drafts` for Android 1.12.0 |
| `GET /api/v1/tasks?day=YYYY-MM-DD` | | `{ today, day, tasks, doneOnce }`; a day that doesn't exist or hasn't come yet gives today |
| `POST /api/v1/tasks`, `PATCH` and `DELETE /api/v1/tasks/:id` | `{ title, details?, target?, unit?, cadence? }`; `PATCH { move: "up" \| "down" }` moves it one place | `{ ok: true, id }`; deleting keeps its history |
| `PUT /api/v1/tasks/:id/log` | `{ day, count, note? }` | `{ ok: true }` |
| `POST /api/v1/experiments`, `PATCH` and `DELETE /api/v1/experiments/:id` | `{ name, target, groups: [{ label, details? }] }`; PATCH takes `{ status: "ended", conclusion? }` or `{ status: "running" }` | `{ ok: true, id }`; results come with `GET /api/v1/analytics` |
| `GET /api/v1/resumes/lab?versions=1&resume=:id` | | `{ lab, history }`: texts, jobs to match to, callbacks, and one resume's versions |
| `POST /api/v1/resumes/lab/:action` | `match`, `preview`, `save`, `dismiss`, `compare`, `source`, `restore` or `sent`; bodies in the route file | `{ ok: true, data }` |

Calendar notes: `date` is the student's local day; `at` is set for timed rounds; `applied` events are
one per day (`id` `applied:<date>`, title "Applied to N jobs", `applicationId` set only when N is 1);
`status` is the round outcome for interviews / assessments and the application status for follow-ups.

Web-only download routes (session cookie): `/api/export/applications?scope=all` (or the applications
page filters `q, status, portal, mode, level, from, to, sort`), `/api/export/activities`,
`/api/export/portals`, `/api/export/template`, `/api/export/calendar` (.ics) and `/api/backup`
(`GET` downloads, `POST` restores and answers with the resumes whose PDF is still to come, `PUT` adds
those PDFs; same-origin only, as JSON or gzipped JSON).

## Brand

Brand assets live in `public/brand/` (logo lockups, mark, avatar), with favicons and the
share image in `src/app/` (`favicon.ico`, `icon.svg`, `apple-icon.png`, `opengraph-image.png`).
- Colours: Ink `#0A0A0A`, Graphite `#1C1C1E`, Signal `#2BFF88`, Mist `#EEEEEE`.
- Stage colours: saved `#A0A0A5`, applied `#5AA9FF`, interview `#FFB020`, offer `#2BFF88`, rejected `#FF5A5F`.
- Type: Inter Tight.
- Product icons: `src/components/brand-icons.tsx`.
- Logo entry animation: the J draws like a pen stroke, the Signal dot lands and pings, a caret
  sweeps in the wordmark, then the tagline rises (~1.9s).
  - Web: `src/components/animated-logo.tsx`, pure SVG + CSS (`globals.css`, "Logo entry").
    It plays on the sign-in and sign-up pages, where the heatmap also fills in as a wave.
  - Android: `mobile/src/components/IntroAnimation.tsx`, on every cold start.
  - Both are static under reduced-motion settings.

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

### Migrations

`npm run db:migrate` applies `db/migrations/*.sql` in order, once each (tracked in `_migrations`),
with the owner connection. Each file runs in its own transaction. New tables enable row-level
security with a `tenant_isolation` policy on `user_id = app_user_id()` and grant access to
`careerquest_app`.

For the hosted database, put the owner connection in `~/.jobtracker/live.env` as
`LIVE_DATABASE_ADMIN_URL` (Supabase: `postgres.<ref>` on port 5432, with
`?sslmode=require&uselibpqcompat=true`), then:

```bash
npm run db:migrate -- --target live --dry-run   # what would run
npm run db:migrate -- --target live
```

Always migrate before deploying code that depends on the new schema.

| File | What it adds |
|---|---|
| `001_init.sql` | users, portals, resume versions, applications, activities, RLS, auth functions |
| `002_status_events.sql` | status history and its trigger |
| `003_fix_same_tenant_trigger.sql` | cross-tenant reference checks |
| `004_interview_rounds_goals.sql` | interview rounds, weekly engineering goals |
| `005_tracks_and_credentials.sql` | career tracks, track presets, encrypted portal logins |
| `006_delete_account.sql` | self-service account deletion |
| `007_reminders_notifications.sql` | reminder settings on `users`, `notification_states` |
| `008_candidate_profile.sql` | `candidate_profiles` (one row per student, RLS; kept off Supabase's REST roles) |
| `009_agent_access.sql` | `agent_keys`, `agent_events`, OAuth `oauth_clients` / `oauth_codes`, `applications.created_via` |
| `010_oauth_clients_policies.sql` | explicit RLS policies on `oauth_clients` (Supabase turns RLS on for new tables) |
| `011_privacy.sql` | DPDP: consent record and nominee on `users`, one-year `access_log`, `privacy_requests` inbox |
| `012_security.sql` | `rate_limits` + `rate_limit_hit()`, `users.sessions_valid_after` ("Sign out everywhere") |
| `013_admin_billing.sql` | `users.role` / `users.plan` (guarded by a trigger), `app_settings` premium switch, `upgrade_requests`, `admin_log`, admin functions |
| `014_openings_resumes.sql` | watchlist fields on `portals`, `openings`, resume company/role/Overleaf fields, `resume_files` (PDF + LaTeX) |
| `015_achievements_premium.sql` | adds `achievements` to `app_settings.premium_features` (locked only while Payments is on) |
| `019_portal_autofill.sql` | `portals.login_origin` (sign-in site for extension autofill), `portal_login_filled` / `portal_password_saved` security log events |
| `020_daily_tasks.sql` | `daily_tasks` (a student's daily, weekly or one-off habits with a target) and `daily_task_logs` (count and note per task per day), with RLS; shown on the Daily Tasks screen (`/tasks`) |
| `021_visibility_counts.sql` | `visibility_counts`: LinkedIn and Naukri profile numbers per student, count and day, with RLS; shown in Analytics |
| `022_opening_details.sql` | `openings.description`, `facts` (what the posting asks for) and `details_checked_at`, for the match score |
| `023_resume_intelligence.sql` | `resume_revisions`, `resume_suggestions`, `applications.resume_revision_id` and its trigger |
| `028_year_wrap.sql` | `wrap_year()`: a student's totals for a year and how many people did as much or more |
| `029_year_wrap_cache.sql` | `wrap_totals` and `wrap_refreshes` (RLS, no policies): everyone's totals, kept between visits |
| `030_year_wrap_consent.sql` | the year wrap counts only people who agreed to the notice of 28 December 2026 or later |
| `031_linkedin_posts.sql` | `linkedin_posts`, `linkedin_drafts` and `linkedin_reports`: a student's own LinkedIn posts with their numbers, the next drafts with what they test, and the written findings, with RLS |
| `032_admin_login_track_records.sql` | `admin_logins` (the admin panel's own login, RLS, no policies) and the functions behind its track records, as numbers only |
| `033_premium_welcome.sql` | `users.premium_welcomed_at`: when the Premium celebration was last shown |
| `035_badge_celebrations.sql` | `users.badges_celebrated`: the highest level of each badge whose celebration was shown |
| `036_dismiss_reasons.sql` | `openings.dismiss_reason`: why a job in Job Finder was dismissed, when the student said |

### Import an existing spreadsheet tracker

Export the Numbers/Excel tracker to CSV (one file per table), create the student's account,
then:

```bash
npm run import:tracker -- --email you@example.com --dir "/path/to/csv/folder"
```

It reads `Applications-Applications.csv` (date, platform, company, title, CTC, experience,
location, status, notes, link) and `Logins-Logins.csv`. Platforms become portals, statuses are
mapped onto the pipeline, and each application lights up its real day on the heatmap. Logins
are stored encrypted. Re-running is safe: rows already imported are skipped, and rows whose
status moved on in the sheet pick up the new status on its real date.

The import connects as the restricted app role (`DATABASE_URL`), so row-level security keeps it
to that student's rows. Options:

- `--target live` imports into the hosted database instead, using `LIVE_DATABASE_URL` and
  `LIVE_CREDENTIALS_KEY` from `~/.jobtracker/live.env`, a private file kept outside the repo.
- `--dry-run` does the whole import in a transaction, reports, then rolls it back.

### Saved answers from a file

`npm run sync:answers -- you@example.com [--file path] [--target local|live] [--overwrite] [--dry-run]`
merges a private JSON file (default `~/jobs/application-answers.json`) into the student's profile:
`{ "profile": { ...profile fields }, "answers": [{ "q": "...", "a": "..." }] }`, validated with the same
rules as `PATCH /api/v1/profile`. New questions are added (matched ignoring case and punctuation) and blank
profile fields are filled; anything already edited in the app is kept unless `--overwrite`. With no
`--target` it syncs local and, when `~/.jobtracker/live.env` exists, live. `sync:numbers` runs it too.

On a Mac, `npm run sync:numbers -- you@example.com` exports the Numbers file itself and imports
it into the local database and, when `~/.jobtracker/live.env` exists, the live one. Set
`SYNC_TARGETS=local` or `SYNC_TARGETS=live` to sync just one.

The CSV parser and the status / platform mapping are shared with the web importer
(`src/lib/csv.ts`, `src/lib/import-map.ts`), so both apply the same duplicate rule. For other
spreadsheets, use Applications → Import in the app, which lets you map columns.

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

## Privacy (India's DPDP Act)

JobTracker follows the Digital Personal Data Protection Act 2023 and the DPDP Rules 2025. The
details, the duties they create for whoever runs the site, and the breach runbook are in
[docs/dpdp-compliance.md](docs/dpdp-compliance.md). In short:

- `/privacy`: the notice, in English and Hindi, with a contact form for requests and complaints.
- Consent is asked before an account exists (sign-up checkbox; first Google sign-in waits on
  `/consent`), recorded with the notice version, and asked again when `PRIVACY_NOTICE_VERSION`
  in `src/lib/privacy.ts` changes. Accounts without it can only read the notice, download their
  data or delete the account; the API answers `403 consent_required` and the MCP connector refuses.
- Settings › Privacy: download data, nominee, recent account activity, sign out everywhere, delete
  account (immediate; only the one-year security log stays).
- Set `PRIVACY_OPERATOR_NAME` and `PRIVACY_CONTACT_EMAIL` in the server environment to publish who
  runs the site and a contact address. Without them the notice points to the contact form.

## Admin page and premium switch

`/admin` has its own username and password. Being signed in to JobTracker, even as an admin, doesn't open it.

- **Overview**: accounts, who is active, applications, callbacks, interviews and offers for everyone together,
  week by week, who is furthest along and who might need help.
- **People**: every account with its numbers, to sort, filter and search, and a track record for each person.
- **Manage**: the premium switch, accounts, upgrade requests, privacy requests with their due dates, and the
  admin log, which also records every sign-in to the panel.

The panel shows numbers only, never a company, role, note, salary, question or password. A person's numbers appear
once they agree to the privacy notice of 31 December 2026 or later, which says so (`admin_may_count()` in migration
032); until then only their account details and number of applications are shown.

Set the login with the owner connection. It asks for the username and password, which are never stored in the
code or the repository (the database keeps a bcrypt hash):

```bash
npm run admin -- you@example.com                  # local
npm run admin -- you@example.com --target live    # hosted
npm run admin -- you@example.com --sql            # prints SQL for the database's SQL editor instead
npm run admin -- you@example.com --revoke         # takes admin rights and the login away
```

Running it again changes the login and ends every open panel session. A session lasts 8 hours, in a cookie only
`/admin` receives; the Android app gets a token from `POST /api/v1/admin/login`. Tries are limited to 10 per
connection and per username in 15 minutes.

**Payments** is a master switch, off by default: every feature is free. Turn it on and tick
features (`src/lib/features.ts`: AI connections, Analytics, Achievements, CSV import) to make them Premium.
There is no checkout yet: students press **Request Premium** and an admin grants it. Data export,
deletion and privacy controls can never be premium. To add a premium feature, list it in
`features.ts` and check `featureAccess()` / `lockedMessage()` (`src/lib/billing.ts`) where it runs.

## Year wrap (25 to 31 December)

`/wrap` is a 30-second video of the student's year, with music: applications, best month and day, active
days, interviews and offers, and where they stand among everyone who sent an application that year. It and
its menu link are there only in the last week of December (the student's time zone), for that year; the
rest of the year the page is a 404 (`wrapYear()` in `src/lib/wrap.ts`).

- **One template, no rendering on the server.** `src/components/wrap/wrap-video.ts` draws every frame on a
  canvas from the time alone, and the student's numbers and matching quotes are filled in by their browser.
- **Saving and sharing:** the browser makes the MP4 too (`src/components/wrap/wrap-file.ts`, WebCodecs through
  mediabunny): it encodes the 900 frames one by one and copies the music in. Don't go back to recording the
  page with `MediaRecorder`: its files come in one-second pieces, and phone apps show or send only the first.
  H.264 "Baseline" comes first because many Android phones make nothing else and Safari can accept "High" and
  then hang; 720x1280 is for phones that can't make full size.
  Phones need a tap to save or share once the file is ready, and on an iPhone **Save video** opens the share
  menu, the only way into Photos.
- **Less motion:** if the device asks for it, each scene is a still picture (`stillAt()`), with a link to
  show the animations anyway.
- **Android:** a card on Home and a row under More, on the same days. They ask `POST /api/v1/wrap` for a link
  (`/w/<token>`) and open it in the phone's browser, where saving and sharing work. The link shows that
  person's wrap and nothing else, isn't a sign-in, and ends after 15 minutes (`src/lib/wrap-link.ts`).
- **Places** come from `wrap_year()` (migrations 028 to 030). It counts across accounts but returns only the
  caller's own totals and head counts, and no counts at all with fewer than 5 people. "Top 2%" is the share
  of people at or above the student, so ties never flatter. Everyone's totals are kept in `wrap_totals` and
  counted again at most once an hour (every 5 minutes below 100 people), by the first visit after that; the
  student's own are always fresh. Only people who agreed to the notice of 28 December 2026 or later are counted.
- **Music:** `public/wrap/music.m4a` is composed by `scripts/wrap/music.ts` (no samples or licences). It's
  128 beats a minute, so 16 bars are exactly 30 seconds and every scene starts on a bar. Change scene
  lengths and the music together.

## Achievements (badges that level up)

`/achievements` (web), Profile › Achievements (Android) and the extension's saved screen show badges
computed on the fly from tracker data: no badge table, nothing to backfill. There is one badge for each
thing worth tracking, 18 in all, and it levels up: Bronze, Silver, Gold, Platinum, Diamond (offers start
at Gold). `src/lib/achievements.ts` holds the badges, their levels and the pure maths;
`src/lib/achievements-server.ts` gathers the facts (submitted applications, stages reached in
`status_events`, `interview_rounds`, `activities`, explored `portals`). Each badge exists only if the
data behind it is recorded: applications sent, companies, best day/week, daily/weekday/weekly streaks,
active days, shortlists, resume views, response rate (50+ applications), interviews, assessments,
rounds cleared, prep sessions, offers, follow-ups and portals. `GET /api/v1/achievements` serves the
app and extension. What counts is checked in `src/lib/achievement-rules.ts`: no repeats of one job,
prep of 15 minutes or more, and only interviews that took place. The response rate badge keeps the best
rate. Achievements is a Premium feature (migration 015): while Payments is on, free plans
see every badge locked with **Request Premium**, and their data isn't read for it.

Below them are six combinations (`COMBOS` in the same file): one badge each for reaching several goals
together, such as 100 applications and 30 active days. They come back as `combos` and aren't part of the 18.

When a badge is earned or levels up, a celebration plays once, on the website or in the app, whichever is open
first: the new metal rises through the badge, and its colour, number and level change as it passes.
`src/lib/badge-celebration.ts` decides what is due by comparing each badge with the last level shown
(`users.badges_celebrated`). Someone's first visit saves the badges they already have without playing them. On the
website it is checked with every page and every save (`components/badge-celebration.tsx`); the app asks
`GET /api/v1/achievements/celebrate` when it opens and after saving, and answers with `POST` once it plays. Changing a
level's number moves everyone to the level their numbers reach now.

The artwork in `public/badges` is 3D renders made by `npm run badges` (see
[scripts/badges](scripts/badges/README.md)). A level's number is part of its picture, so **changing a
level means rendering that badge again**. Shared cards keep badge ids like `applications:250`; an id
whose level no longer exists shows the highest current level that number reaches.

## Job Finder: watching product companies' own career boards

**Job Finder** (`/openings`; the page was called Openings, and the address, API, database and connector tools keep that name) reads the career site of every company a student watches, keeps software
roles in India that fit the search (same title rules as `~/jobs/job_watch.py`) and lists them to save,
mark applied or dismiss; saving creates the application. The connector has `watch_companies`,
`check_openings`, `list_openings`, `update_opening` and `score_job`.

- **Choosing companies**: the Companies button (website and app) offers the list in
  `src/lib/watch-companies.ts`. A watched company is a career portal with `is_product` set; `ats` and
  `ats_slug` say how its site is read (`src/lib/watchlist.ts`). Stopping keeps the portal, its login and
  its applications, and hides that company's new openings.
- **Reading sites** (`src/lib/job-boards.ts`): shared hiring systems (Greenhouse, Lever, Ashby,
  SmartRecruiters, Workday, Eightfold, Oracle, TalentBrew, MyNextHire, Rippling, Personio, Paradox) and single sites (Google,
  Apple, IBM, Amazon, Atlassian, Snap, Juspay, MakeMyTrip, Zerodha, Urban Company, Jio, Pega, Dynatrace). Only what a site
  serves to any visitor is read. Workday sites go one at a time because they rate-limit.
- **Sites that aren't read**: those that block automatic requests, or that we can't read yet. The page
  names every company that wasn't checked, why, and its link: these, and any that failed in the last check
  (`portals.check_error`). Don't work around a block. The link of a company that can't be read opens its
  software jobs in India from the last 7 days on LinkedIn (`linkedin` in `watch-companies.ts` is its number
  there), and one more link opens all of them in a single list.
- **A site that changed its format** throws, so it shows up as "didn't answer" and never as "no jobs".
- **One press reads everything**: a call to `/openings/refresh` reads for a minute or two and returns
  `left`; the website and the app (`check-all.ts`, the same file in both) call again with
  `since: startedAt` until it's 0, resting when a site says it's busy. Each site's jobs are saved as soon
  as it's read. Sites that never answer are named at the end.
- **What the list shows**: New starts on the last 7 days (`MAX_AGE_DAYS`, also in the app's
  `OpeningMatch.tsx`); the filter turns off to show the
  14 days that are kept. A job whose site gives no date counts from when it was first found. A job its
  site has stopped listing gets `closed_at` and leaves New (saved ones say "no longer listed").

To add a company, find its feed and add a line to `watch-companies.ts`. A new kind of site also needs a
reader, a sample in `test/job-boards.test.ts`, and a migration that allows its name (like 027). Students
already watching a company whose site becomes readable get it on their next check.

### Match score: which jobs are worth applying to

Each job gets a score out of 100 and one piece of advice: Apply immediately, Apply, Read it first,
Low priority, Skip or Already applied. The rules are in `src/lib/job-match.ts` (no AI call, no
database) and `src/lib/opening-scores.ts` runs them over a student's openings.

- **Reading the job**: the check also saves the description (from the feed, or one request per job for
  SmartRecruiters, Workday and Eightfold, at most 60 a check) and works out required skills, "nice to
  have" skills, years, degree, and conditions such as a bond, contract or night shifts. When only the
  title could be read there is no score, and the advice is "Read it first". A job the site won't show
  (taken down; Workday answers 403) is asked for again a day later and doesn't stop the jobs behind it
  (`src/lib/read-in-turn.ts`).
- **One entry per job**: a job listed twice (another city, or an old link) is one entry, shown by its
  best copy that could be read. Dismissing it dismisses every copy.
- **Score**: skills 35, main stack 20, experience 25, seniority 10, location 10. A gap that other
  strengths can't make up for caps the total: too few years, a main language the student doesn't
  know, a management role, a job for people with less experience ("0 to 3 years", SDE I), or a title
  in another field (systems, infrastructure, data, machine learning, mobile, testing) their skills
  don't show. "A language such as Java" is an example, not a requirement; when the student has none
  of the languages named, the advice is "Read it first".
- **Resume**: every stored resume version is compared with the job, and the best one is named.
- **Advice** also weighs how old the posting is and open applications at that company: posted more
  than 7 days ago (`MAX_AGE_DAYS`), or 2 open applications there from the last 30 days (`COMPANY_LIMIT`,
  `COMPANY_DAYS`), means Low priority. An application without a date counts as recent. When no years, or no
  skills at all, could be found in the posting, the advice is "Read it first" and says which.
- **Levels in titles** (`titleLevel`): Senior, Lead, Director, Vice President and so on, against the student's
  own years. Codes such as "IC4" mean a different level at each company, so only those in `CODES` are read;
  the rest count as unknown.
- **Dismissing** asks why (one tap, or none): `openings.dismiss_reason`, one of `DISMISS_REASONS`. The Dismissed
  tab adds them up. They show what the list gets wrong; no score changes because of them.
- **Duplicates**: the same job under another link or on another board is shown once, and one that was
  already applied to elsewhere is marked. Only a matching job id or description counts as certain; a
  similar title at the same company is shown as a warning.

It estimates fit, not the chance of being shortlisted. After changing how postings are read, raise
`FACTS_VERSION` so saved readings are redone from the stored descriptions.

Watch the whole list for one student at once, or a private list with `--file path.json`:

```bash
npm run import:watchlist -- you@example.com [--target live]
```

## Company resumes

Each resume version can hold a PDF and its LaTeX source (`resume_files`) plus an Overleaf link,
named like `bipin_resume_4yrs_{company}` and linked to the applications it was sent with. Profile >
Resumes lists them (view, download, Overleaf) and uploads new ones; the connector has
`list_resumes`, `get_resume` and `save_resume` (PDF as base64). `~/jobs/resume_tool.py` copies the
base resume per company, compiles it with tectonic and uploads it.

### Matching, versions and callbacks

The Resumes page (`/resumes`) works from the LaTeX source, so a PDF alone isn't enough.

- **Match to a job:** reads a job description (pasted, or saved on an application), sorts its skills
  into required and nice to have, and says where each one shows in the resume. Without a chosen resume
  it picks the closest of the student's different texts. It lists the most relevant existing lines and
  suggests edits that only reorder lines or name a skill already on record.
- **Rewording** comes from a connected AI (`match_resume_to_job`, then `suggest_resume_edits`). There is
  no AI key on the server. Suggestions wait on the Resumes page; nothing changes without a yes.
- **Nothing invented:** the facts are the profile and the resume named `..._base` (without one, the first
  version of each resume). Every number, skill, name and claim in a new line must be in the old line or
  in evidence quoted word for word, and a line about one job can't use evidence from another
  (`src/lib/resume-grounding.ts`). This catches invented facts, not every misleading sentence.
- **Versions:** each saved text is a `resume_revisions` row with its reason. The diff shows the changed
  words, the recorded reason and any fact that isn't on record. Restoring adds a version.
- **Callbacks:** a trigger records the version that existed on the day of applying
  (`applications.resume_revision_id`), so later edits don't take the credit. Resumes with the same text
  count as one. The version stays unknown when no text was saved by then.

The full-account backup includes the PDFs, the LaTeX, every version and the suggestions.

## Security

- Postgres row-level security on every student table; the app connects as a restricted role.
- Admin rights and plans can only change through owner-run database functions (a trigger blocks
  the app role), and every admin change is logged.
- Rate limits (Postgres-backed, hashed keys): sign-in 10 per email and 30 per IP per 15 minutes,
  sign-up 10 per IP per hour, the privacy form, OAuth registration and token requests.
- Sessions are signed, HTTP-only cookies; "Sign out everywhere" invalidates every older token.
- Security headers on every response (CSP, HSTS, frame-ancestors none, nosniff, referrer and
  permissions policies) from `next.config.ts`; the CSP is production-only.
- Error pages (`error.tsx`, `global-error.tsx`, `not-found.tsx`) show a reference instead of the
  error, and API routes return JSON errors without internals.
- Portal icons are fetched through `/api/favicon`, so browsers never call Google for them.

## Project layout

```
db/migrations/         SQL schema, row-level security policies, triggers, auth functions
scripts/               migrate + seed
src/proxy.ts           optimistic auth redirect (Next 16's renamed middleware)
src/db/                Drizzle schema + withUser() tenant-scoped transactions
src/lib/auth/          sessions, sign-up / sign-in actions
src/lib/data.ts        read-side data access layer (all queries scoped by RLS)
src/lib/actions.ts     server actions (validated with Zod)
src/lib/reminders.ts   reminders computed on the fly + read / dismiss / snooze state
src/lib/calendar.ts    calendar events and the .ics export
src/lib/csv.ts, import-map.ts, importer.ts, exports.ts   CSV parsing, column mapping, import, exports
src/lib/backup.ts, backup-schema.ts, backup-client.ts   JSON backup, transactional restore, sending a file from the browser
src/lib/inbox-actions.ts                               server actions for reminders, settings, import
src/app/(auth)/        login, signup
src/app/(app)/         dashboard, applications, portals, activity, analytics, calendar, inbox, settings
src/app/api/v1/        mobile API (Bearer token)
src/app/api/export/, api/backup/   web downloads and restore (session cookie)
src/components/        heatmap, applications table/board, portals, dialogs, charts, bell, calendar
```

## AI agents (MCP connector)

Claude and other AI agents can read a student's profile, saved answers and applications (to
fill job forms) and log what they applied to, through an MCP server at `/api/mcp`
(Streamable HTTP, stateless, JSON responses; protocol versions 2024-11-05 to 2025-11-25).

**Connecting**
- **Claude app / claude.ai:** Settings › Connectors › Add custom connector, paste
  `https://<site>/api/mcp`. Claude registers itself (`/api/oauth/register`), the student signs in
  and approves on `/oauth/authorize`, and Claude gets an access token (24 h) plus a refresh token
  (90 days, single-use, rotated). Discovery: `/.well-known/oauth-protected-resource` and
  `/.well-known/oauth-authorization-server`.
- **Claude Code / any MCP client:** create a key in Settings › AI connections, then
  `claude mcp add --transport http jobtracker https://<site>/api/mcp --header "Authorization: Bearer <key>"`.

**Tools**
- **Read:** `get_candidate_profile`, `find_saved_answer`, `check_already_applied`, `list_applications`, `get_application`.
- **Write:** `log_application` (refuses duplicates), `update_application` (status, dated note, follow-up),
  `save_answer`, `update_profile`, `log_activity`, `log_profile_numbers` (LinkedIn and Naukri profile numbers).

**Security**
- Keys are 256-bit random secrets; only their SHA-256 is stored. They're read-only or read & write,
  expire (30/90/365 days for keys; refresh-based for connected apps), and can be revoked on the web
  or in the Android app.
- A key only ever acts as its student: every query runs under row-level security.
- No tool deletes anything, manages keys or reads saved portal passwords. To sign in to a career
  portal while filling an application, the agent (or the student) clicks **Fill saved login** in the
  Chrome extension: the extension fills the password straight into the page, so it never passes
  through the agent or this connector. The agent then only clicks Sign in. CAPTCHAs and SMS codes
  stay with the student.
- Agent keys are not accepted by the app's own API or server actions, and session tokens are not
  accepted by `/api/mcp`.
- OAuth:
  - PKCE S256 is required, and redirect URIs must match exactly (https, or http on loopback).
  - Codes are one-time and last 5 minutes; a failed PKCE check burns the code.
- Writes are rate-limited (30 a minute per key). Every change an agent makes is logged
  (`agent_events`) and shown in Settings and the app, and applications it creates are tagged
  "via <agent>".

## Phase 4: Chrome extension

`extension/` is a Manifest V3 extension with no build step:
- **Track this job:** reads the current tab only when you click it (`activeTab`), using schema.org
  `JobPosting` data, site-specific readers for LinkedIn, Naukri, Instahyre, Indeed, Wellfound,
  Greenhouse, Lever, Ashby, Workday and SmartRecruiters, and a generic fallback. You get a prefilled
  form, a duplicate-link warning, and a save to `POST /api/v1/applications`.
- **Log a visit:** when the tab is one of your portals.
- **Opt-in auto-detect:** off by default. It needs the optional `tabs` permission, compares hostnames
  locally, and logs at most one visit per portal per day only if you turn that on too.
- **Saved logins:** on a portal's sign-in page, **Fill saved login** puts your saved username and
  password into the form (it never presses Sign in). **Auto-fill on this site** does it whenever that
  site shows its sign-in form; it is per site and asks Chrome for access to that site only. On a
  create-account form, **Generate and save password** makes a strong random password
  (`crypto.getRandomValues`), fills both password boxes and saves it, encrypted, to that portal.
  The password goes from the server to the background worker to the page and is never stored,
  logged or shown to the popup.

Tests: `cd extension && npm install && npm test` (jsdom fixtures). Build the download zip with `npm run package`.
`node test/e2e/autofill.e2e.js` checks saved-login autofill end to end against a running server
with local sign-in and create-account fixture pages (see [extension/README.md](extension/README.md)).
It has its own toolchain and is excluded from the app's lint and type checks.

## Android app

`mobile/` is an Expo SDK 58 app with:
- a floating tab bar;
- Home (streak, stats, heatmap, goals, up next);
- Applications, with search, sort, long-press status changes, detail, rounds and follow-ups;
- Activity, Portals, Inbox, Calendar;
- Reminders, with opt-in local phone notifications;
- Profile, with CSV export and account deletion.

Release builds are signed with an upload key kept outside the repo and minified with R8. See
[mobile/README.md](mobile/README.md) for building, signing and installing on a phone. To ship a new build, publish it
as a GitHub release with the asset named `jobtracker.apk` (bump the version in `app.json` first), e.g.
`gh release create v1.3.0 path/to/jobtracker.apk`. Settings always links to the latest release.

The app tells people about it too: Home shows a notice when `GET /api/v1/app-version` (public) names a newer version than
the one installed (`mobile/src/components/AppUpdate.tsx`). The server reads that version from the release's tag, within the
hour, so the tag must be `v` plus the version in `app.json`.

## iPhone and iPad

Apple only allows installable files through the App Store or TestFlight (a paid developer account), so iPhones
install the website: Safari › Share › Add to Home Screen. It opens full screen with its own icon. The steps are in
Settings › iPhone and iPad app and in the "Get the app" pop-up (`src/components/iphone-install.tsx`). The manifest is
`src/app/manifest.ts`; `src/proxy.ts` must leave `/manifest.webmanifest` public, because browsers fetch it without cookies.
There are no push notifications or offline mode on iPhone.

## Not done yet

- **Hosting:** the app runs on this Mac. Deploying it (any Node host plus managed Postgres), with HTTPS, is what
  makes the APK and extension work away from home Wi-Fi.
- **Google sign-in:** it's built, but needs OAuth keys in `.env.local`.
- **Store listings:** Play Store and Chrome Web Store (privacy policy, screenshots, review).
