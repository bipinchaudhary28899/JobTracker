# DPDP compliance

How JobTracker meets India's **Digital Personal Data Protection Act, 2023** (the Act) and the
**DPDP Rules, 2025** (the Rules), and what the person who runs it still has to do by hand.

The Rules were notified in November 2025. Most duties (notice, consent, security, breach reporting,
rights, retention) apply from about **13 May 2027**, 18 months after notification. JobTracker
already does all of them.

This is an engineering checklist, not legal advice. Have a lawyer read the notice before relying on it.

## Roles

- **Data Fiduciary**: whoever runs this deployment (set `PRIVACY_OPERATOR_NAME`). Not a Significant
  Data Fiduciary, so no DPO, impact assessment or audit is needed unless the government notifies otherwise.
- **Data Principals**: students with accounts, and people whose details students save (recruiters, interviewers).
- **Data Processors**: Supabase (database, Tokyo), Vercel (hosting, mainly US), Google (only for
  Google sign-in), and the AI apps a student connects.

## Where each duty lives

| Duty | Where |
|---|---|
| Notice before consent, standalone, plain language, itemised data and purposes (s.5, Rule 3) | `/privacy` (`src/components/privacy-notice.tsx`) |
| Notice in English or an Eighth Schedule language (s.5(3)) | English and Hindi on `/privacy`; others on request |
| Notice to people who agreed before the Act (s.5(2)) | Accounts with no consent record are sent to `/consent` |
| Free, specific, informed, unambiguous consent (s.6) | Unticked checkbox at sign-up (web, app); first Google sign-in creates nothing until `/consent` |
| Proof of consent (s.6(10)) | `users.privacy_notice_version`, `users.privacy_consent_at`, `access_log` `consent_given` |
| Re-consent when the notice changes | Bump `PRIVACY_NOTICE_VERSION` in `src/lib/privacy.ts` |
| Withdrawal as easy as consent (s.6(4)) | Delete account: Settings › Privacy, the consent screen, the app's Profile; AI connections disconnect separately |
| No processing without consent | `requireUser` redirects to `/consent`; the API answers `403 consent_required`; the MCP connector refuses |
| Security safeguards (s.8(5), Rule 6) | RLS on every table, restricted DB role, AES-256-GCM portal passwords, hashed keys, HTTPS + HSTS + CSP, rate limits |
| Access logs kept one year (Rules 6(1)(c), 6(1)(e), 8(3)) | `access_log` (sign-ins, consent, exports, deletion, with IP and device); purged after 13 months |
| Erase when consent is withdrawn (s.8(7), s.12) | `delete_my_account()` cascades every row at once |
| People who run JobTracker see only what the notice says | The admin panel has its own sign-in and shows numbers, never records, and only for people who agreed to a notice that says so (`admin_may_count()`, migration 032) |
| Retention limits | Account data: while the account exists. Security log: 1 year. Closed privacy requests: 1 year. Rate-limit counters: 1 day, hashed |
| Contact for questions (s.8(9), Rule 9) | `PRIVACY_CONTACT_EMAIL` plus the contact form on `/privacy` |
| Grievances answered in at most 90 days (s.13, Rule 14) | `privacy_requests`; the admin page shows the 30-day promise and the 90-day legal limit, and flags overdue ones |
| Access to a summary of data and recipients (s.11) | Download my data (backup JSON); the notice lists every recipient; Recent account activity |
| Correction and erasure (s.12) | Edit in place; delete account; or ask through the form |
| Nomination (s.14) | Settings › Privacy › Nominee |
| Children (s.9, Rule 10) | 18+ declaration at sign-up and on `/consent`; the notice says child accounts are deleted |
| Transfer outside India (s.16) | Disclosed in the notice; no restricted country is used |
| Breach notice (s.8(6), Rule 7) | Runbook below |

## What the operator must do

1. **Publish who you are and how to reach you.** In Vercel, set `PRIVACY_OPERATOR_NAME` and
   `PRIVACY_CONTACT_EMAIL`, then redeploy. Until then the notice says "its operator" and points to the form.
2. **Answer privacy requests.** Check the admin page at least weekly. Reply by email within 30 days and
   record what you did. Before acting on a request, confirm it comes from the account's own email
   address. For a nominee, ask for proof of death or incapacity first.
3. **Reset the database owner password** if it was ever shared, and keep the new connection only in
   `~/.jobtracker/live.env` (`LIVE_DATABASE_ADMIN_URL`).
4. **Data processing agreements.** Make sure the Supabase and Vercel DPAs are in place (both offer
   standard ones).
5. **Backups.** Check Supabase › Database › Backups. The Rules expect continuity after a compromise
   (Rule 6(1)(d)). If the plan has no automatic backups, upgrade or schedule an encrypted `pg_dump`,
   keep it no longer than 7 days, and say so in the notice.
6. **Have the Hindi notice reviewed** by a native speaker, and the whole notice by a lawyer.
7. **Never put real personal data in this public repository** (seed data is fictional).

## Breach runbook (Rule 7)

A personal data breach is any unauthorised processing, or accidental disclosure, access, change or
loss of personal data.

1. **Contain** (first hour):
   - Rotate whatever leaked: the database passwords, `SESSION_SECRET` (this signs everyone out) and
     the Vercel tokens. Rotating `CREDENTIALS_KEY` means re-encrypting saved portal passwords first.
   - Revoke AI keys if they may be exposed.
   - Turn off the affected feature if needed.
2. **Assess**: what data, whose, since when. Sources: `access_log`, `admin_log`, `agent_events`,
   Vercel and Supabase logs. Keep notes with timestamps.
3. **Tell each affected person without delay**, in plain words:
   - what happened, when, and what data was involved;
   - the likely consequences for them;
   - what you have done and are doing about it;
   - what they can do to protect themselves (for example, change passwords reused on job portals);
   - how to contact you.
4. **Tell the Data Protection Board of India without delay** with an initial report. Send the
   detailed report **within 72 hours** of learning of the breach (or longer if the Board allows), covering:
   - the facts, the cause and who caused it, if known;
   - what was done to stop it and prevent a repeat;
   - the reports sent to affected people.

   MeitY's site (meity.gov.in) lists the Board's current online office.
5. **Record** the breach, decisions and notices. Keep the record with the security log.
