# JobTracker for Chrome

**Manifest Your Next Job.**

An optional Chrome extension (Manifest V3) for JobTracker. Open a job posting, click the
JobTracker icon, check the details it read from the page, and save the job to your tracker.
It can also log a visit to one of your career portals.

It doesn't track your browsing. It reads a page only when you click its icon, and only
that tab. Portal detection and saved-login auto-fill are separate opt-in settings, off by default.

Plain HTML, CSS and JavaScript. There's no build step and nothing to install at runtime.

## Install (load unpacked)

1. Get the folder: use `extension/` in this repo, or unzip `jobtracker-extension.zip`
   (the web app serves it at `/downloads/jobtracker-extension.zip`).
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the folder that contains `manifest.json`.
4. Pin JobTracker from the puzzle-piece menu so the icon stays in the toolbar.

Needs Chrome 116 or newer (or another Chromium browser).

## Sign in

1. Click the JobTracker icon.
2. Enter your JobTracker email and password.
3. **JobTracker server** defaults to `http://localhost:3100`.
   - The extension checks the address with `GET /api/v1/health`, which must answer `{ ok: true, app: "jobtracker" }`.
   - If you enter a different address, Chrome asks once for permission to reach that one server.
4. Sign-in calls `POST /api/v1/auth/login`. The extension keeps the returned token, never your password.
   Tokens last 14 days; after that the popup asks you to sign in again.

When you're signed in, the popup shows your name (from `GET /api/v1/me`). Sign out is the
arrow icon at the top right, or **Sign out** in Settings.

## Track a job

Open a job posting and click the icon. The popup reads the current tab and prefills a form:

- company and job title (both required);
- status: **Applied** (default), **Saved** or **Interested**;
- location, work mode and employment type;
- salary;
- source portal: preselected when the tab is on one of your portals;
- job link, with tracking parameters removed;
- notes;
- the job description, trimmed to 4,000 characters (untick it if you don't want to save it).

Edit anything, then press **Save to JobTracker** (`POST /api/v1/applications`). Afterwards,
**Open in JobTracker** takes you to your applications.

### Duplicates

If you already track a job with the same link, the popup warns you before saving and the
button changes to **Save anyway**. It compares links after removing tracking parameters, so
a LinkedIn search page with `?currentJobId=123` matches `/jobs/view/123/`.

### Salary

Rupee amounts in lakhs ("12–18 LPA", "₹12,00,000 – ₹18,00,000 a year", "₹50,000 per month")
are converted to the app's LPA fields. Anything else, such as dollar amounts, is added to the
notes as `Salary: …` so nothing is lost.

### Where the details come from, in order

1. schema.org `JobPosting` data in JSON-LD, then microdata. Most career sites and ATSs publish this.
2. Site-specific readers for:
   - job boards: LinkedIn Jobs, Naukri, Instahyre, Indeed, Wellfound;
   - applicant-tracking systems: Greenhouse, Lever, Ashby, Workday, SmartRecruiters.
3. Page heuristics:
   - the page title, e.g. "Job Application for X at Y" or "X at Y | Careers";
   - Open Graph tags;
   - "Location" or "Employment type" labels;
   - the job-description block.

Job sites change their markup, so a site-specific reader can stop working. When that happens,
the other sources still fill what they can and you can edit everything. The popup reads only
the top frame, so a Greenhouse form embedded in an iframe on a company site isn't read.

Chrome doesn't let extensions read `chrome://` pages, the Chrome Web Store or the PDF viewer.
On those pages you can still fill the form in by hand.

## Log a portal visit

If the tab is on one of your career portals, the popup shows **Log a visit to &lt;Portal&gt;**.
It calls `POST /api/v1/portals/{id}/visit`, which adds an "Explored portal" activity to today.
Portals are matched on this computer against your own list (`GET /api/v1/portals`):

- `in.indeed.com`, `www.indeed.com` and other country subdomains count as the same site;
- a portal saved with a path only matches pages under that path, or pages that look like
  job pages. For example, Google Careers matches `/about/careers/...` but not Google Search.

## Saved logins: fill and save portal passwords

JobTracker can keep a login for each portal (Portals, then **Saved login** on the web). The
password is encrypted on your server. The extension fills it into the portal's own sign-in page,
so neither you nor an AI agent filling applications for you has to type it, and the agent never
sees it. You (or the agent) still press **Sign in**. CAPTCHAs and SMS codes stay with you.

When the tab shows a sign-in or create-account form, the popup shows a **Saved login** card.

- **Fill saved login** (sign-in page): fills the saved username or email and the password. It
  never submits the form. Two-step sign-ins that ask for the email first get the email, then you
  open the popup again on the password step.
- **Auto-fill on this site** (off by default, per site): fills empty username and password boxes
  whenever this site shows its sign-in form, once per page load, without submitting. Turning it on
  asks Chrome for access to this one site; turning it off gives that access back. Removing the
  site's access in `chrome://extensions` also turns it off.
- **Generate and save password** (create-account page): type your email first, then press it. It
  makes a 20-character random password with `crypto.getRandomValues` (shorter if the form's
  `maxlength` demands), saves it encrypted to the portal for this site, then fills the password
  and confirmation boxes. If the site has no portal yet, it creates one (you can name it); if the
  portal already has a saved password, it asks before replacing it.

Which login is used: the server returns only the portal whose link, or whose **Sign-in page**
(set in the web dialog, or recorded when the extension saves a password there), is on the tab's
site. `www.` is ignored; other subdomains and ports must match. On hiring sites many companies
share (Lever, Greenhouse, iCIMS…) the company part of the path must match too. Logins are filled
only on https pages (and http on this computer, for testing).

How the password travels:

1. When the popup opens on a sign-in form it asks `POST /api/v1/portals/autofill` with
   `{ url, check: true }` (the page's origin and path, never the query). The answer says whether
   there is a login, with no password.
2. **Fill saved login** sends the popup's request to the background worker, which asks the same
   endpoint without `check` and gets the password.
3. The worker injects `lib/login-form.js` into the tab and calls it with the login: one
   `chrome.scripting` call into the extension's isolated world, where the page's scripts can't
   reach it. The code checks the tab is still on the same site, then sets each value with the
   native setter and fires `input` and `change`, so React, Workday and similar forms register it.
4. The worker drops the password. It is never written to `chrome.storage`, logged, or sent to the
   popup; the popup only hears "filled".

Generating works the same way the other direction: the worker reads the typed email and the
password rules from the page, generates the password, saves it with
`POST /api/v1/portals/autofill/save`, and then fills it. Only the top frame is read, so a sign-in
form inside an iframe isn't found.

## Optional: portal detection (off by default)

Open Settings from the gear icon, or right-click the icon and choose **Options**.

| Setting | What it does |
|---|---|
| **Highlight career portals I visit** | Puts a green dot on the toolbar icon when the active tab is one of your portals. Turning it on asks Chrome for the optional `tabs` permission, which Chrome describes as "Read your browsing history". Turning it off gives the permission back. |
| **Also log one visit per portal per day automatically** | Off by default, and works only while the first setting is on. The first time each day that you open one of your portals, it logs one visit. |

How it works:

- The background worker compares the active tab's address with your cached portal list, in memory.
- The address is then discarded. It is never written to storage and never sent anywhere.
- The only request detection can make is the visit log itself (`POST /api/v1/portals/{id}/visit`).
- Today's "already logged" list holds portal IDs only, and resets each day in your JobTracker time zone.

## Privacy model

| | |
|---|---|
| **Read** | The current tab, only when you click the icon (`activeTab`), only to fill the form. With portal detection on, the active tab's address, which is compared with your portals and then discarded. On sites where you turned on auto-fill, whether the page shows a sign-in form. |
| **Sent** | Only to your JobTracker server: your email and password at sign-in, the job you save, and portal visits you log (or the once-a-day automatic visit, if you turned it on). On a sign-in or create-account page, that page's origin and path (to find its saved login), and a password you chose to generate and save. |
| **Received** | A saved portal password, only to fill that portal's own sign-in page, held in the background worker's memory for that one fill. |
| **Stored in this browser** (`chrome.storage.local`) | The server address and sign-in token. Your name, email and time zone. Your portal list (id, name, URL). The two settings. Today's list of portal IDs already logged. The sites where you turned on auto-fill (origins only). Never a portal password. Signing out deletes everything except the server address and settings. |
| **Never** | Browsing history, analytics, third-party services, remote code or web fonts. The Inter Tight font is bundled. |

## Permissions

| Permission | Why | When |
|---|---|---|
| `storage` | Keep the token, settings and portal list. | Always |
| `activeTab` | Read the current tab after you click the icon. | Always (granted per click) |
| `scripting` | Run `lib/extract.js` (job reader) or `lib/login-form.js` (sign-in form) in that tab at that moment. | Always |
| `http://localhost:3100/*` (host) | Reach a JobTracker server on this computer. | Always |
| `tabs` (optional) | See the active tab's address for portal highlighting. | Only after you turn on detection |
| `http://*/*`, `https://*/*` (optional host) | Declared so the extension can ask for one origin at a time at runtime: your self-hosted server, or a portal where you turn on **Auto-fill on this site**. Nothing is granted until you approve Chrome's prompt. | Only for the server you enter and the sites you turn auto-fill on for |

There are no content scripts and no `<all_urls>` access.

## Files

```
manifest.json        MV3 manifest
popup.html/.js       sign in, track this job, log a visit
options.html/.js     server, portal detection, privacy, permissions
background.js        service worker: portal detection (does nothing while it is off), saved-login fill
lib/extract.js       job reader: a pure function extractJob(document, url)
lib/login-form.js    finds and fills sign-in / create-account forms, generates passwords
lib/portals.js       matches a URL against your portals
lib/common.js        REST client, storage, settings, daily visit log
styles/, fonts/, icons/
test/                unit tests, fixtures, end-to-end check, screenshot preview (dev only)
scripts/package.sh   builds the zip
```

## Development

```bash
cd extension
npm install        # dev only: installs jsdom for the tests
npm test           # unit tests: job reader, portal matching, background worker, manifest, saved-login fill
```

End-to-end check of saved-login autofill: the real background worker against a running server and
the fixture pages in `test/fixtures/login` (sign-in, create-account, two-step and a late-rendering
page; `framework.js` makes their inputs behave like React-controlled ones). It creates a "Fixture
Careers" portal on the account and deletes it at the end. Passwords are compared, never printed.

```bash
python3 -m http.server 8765 --bind 127.0.0.1 --directory test/fixtures/login
JT_EMAIL=you@example.com JT_PASSWORD='…' node test/e2e/autofill.e2e.js
```

End-to-end check of the real popup against a running server, in jsdom with a stubbed `chrome`.
It's a dry run by default: POSTs are answered locally, so nothing is written.

```bash
JT_EMAIL=you@example.com JT_PASSWORD='…' node test/e2e/popup.e2e.js
```

Screenshots in `screenshots/` come from `test/preview/`. `node test/preview/build.js`
generates popup and options pages with a fake `chrome` API. Serve the folder with
`python3 -m http.server 8765` and open `/test/preview/popup.html?view=main` (or `signin`,
`duplicate`, `saved`), or `/test/preview/options.html?view=options-on`.

After changing the extension, click the reload arrow on its card in `chrome://extensions`.

## Package for the Chrome Web Store

```bash
cd extension
npm run package    # → ../public/downloads/jobtracker-extension.zip
```

The zip has `manifest.json` at its root and only the runtime files. It leaves out tests,
screenshots, `node_modules` and dev files. The same zip is what the web app offers as a download.

To publish later (this hasn't been done):

1. Bump `version` in `manifest.json`.
2. Run `npm run package`.
3. Upload the zip in the Chrome Web Store Developer Dashboard.
4. Fill in the listing:
   - **Single purpose:** save job postings to your JobTracker account.
   - **Permission justifications:** use the table above.
   - **Data use:** declare authentication information (sign-in token) and website content
     (the job page you choose to save). Data is sent only to the user's own JobTracker
     server and is not sold or used for anything else.
   - **Assets:** a 128×128 icon (`icons/icon-128.png`) and 1280×800 screenshots.
5. A public listing needs a public HTTPS server address. `localhost:3100` works only for local use.
