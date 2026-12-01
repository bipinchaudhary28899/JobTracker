# JobTracker for Chrome

**Manifest Your Next Job.**

An optional Chrome extension (Manifest V3) for JobTracker. Open a job posting, click the
JobTracker icon, check the details it read from the page, and save the job to your tracker.
It can also log a visit to one of your career portals.

It doesn't track your browsing. It reads a page only when you click its icon, and only
that tab. Portal detection is a separate opt-in setting and is off by default.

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
| **Read** | The current tab, only when you click the icon (`activeTab`), only to fill the form. With portal detection on, the active tab's address, which is compared with your portals and then discarded. |
| **Sent** | Only to your JobTracker server: your email and password at sign-in, the job you save, and portal visits you log (or the once-a-day automatic visit, if you turned it on). |
| **Stored in this browser** (`chrome.storage.local`) | The server address and sign-in token. Your name, email and time zone. Your portal list (id, name, URL). The two settings. Today's list of portal IDs already logged. Signing out deletes everything except the server address and settings. |
| **Never** | Browsing history, analytics, third-party services, remote code or web fonts. The Inter Tight font is bundled. |

## Permissions

| Permission | Why | When |
|---|---|---|
| `storage` | Keep the token, settings and portal list. | Always |
| `activeTab` | Read the current tab after you click the icon. | Always (granted per click) |
| `scripting` | Run `lib/extract.js` in that tab at that moment. | Always |
| `http://localhost:3100/*` (host) | Reach a JobTracker server on this computer. | Always |
| `tabs` (optional) | See the active tab's address for portal highlighting. | Only after you turn on detection |
| `http://*/*`, `https://*/*` (optional host) | Declared so the extension can ask for your self-hosted server's one origin at runtime. Nothing is granted until you enter a server and approve Chrome's prompt. | Only for the server you enter |

There are no content scripts and no `<all_urls>` access.

## Files

```
manifest.json        MV3 manifest
popup.html/.js       sign in, track this job, log a visit
options.html/.js     server, portal detection, privacy, permissions
background.js        service worker: portal detection (does nothing while it is off)
lib/extract.js       job reader: a pure function extractJob(document, url)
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
npm test           # unit tests: job reader, portal matching, background worker, manifest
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
