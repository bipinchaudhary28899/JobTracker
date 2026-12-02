# JobTracker for Android (React Native / Expo)

_Manifest Your Next Job._

The JobTracker mobile app (package `com.jobtracker.app`, Expo SDK 58, React Native 0.88). It talks to the
web app's REST API (`/api/v1`) with a Bearer token kept in the Android keystore (`expo-secure-store`).
Every request is still scoped by Postgres row-level security on the server, so a student only ever sees
their own data.

## What's in the app

| Area | What you can do |
| --- | --- |
| **Sign in / Sign up** | Email and password, a show/hide eye, and "Re-enter password" on sign-up. Pick a career track (software, data, design, product, marketing, sales, finance, operations, general). **Server settings** lets a real phone point at your computer or a deployed server. |
| **Home** | Streak card with motivational lines; Add application and Log activity buttons; six stat cards with month-over-month comparisons; the yearly heatmap (month and weekday labels, scrolls to today; tap a day for details or to log for it); Up next (from the inbox); weekly goals including contributions; pipeline; follow-ups; recent activity. Bell (unread count) and calendar in the header. |
| **Applications** | Search (company, title, city), status chips with counts, sort (recent, A–Z, follow-up), pull to refresh. Long-press a row to change its status. **+** to add one, with role suggestions for your track. |
| **Application detail** | Change status; set or clear a follow-up date; interview rounds (add, edit, record the result, delete); timeline; open the job posting; delete the application. |
| **Activity** | Timeline grouped by day with contribution counts. **Log** to add a step (type, day stepper, how many, minutes, portal). |
| **Portals** | Search; All, Favourites and In use filters; per-portal stats and callback rate. **Open** opens the site and logs a visit (nothing else is tracked). Saved login email and method are shown; passwords never reach the phone. |
| **Inbox** | Reminders grouped Overdue / Today / Upcoming (follow-ups, interviews, assessments, no-response, daily goal). Tap to open; long-press to mark read, snooze or dismiss; mark all read. |
| **Calendar** | Month grid with coloured event dots, a day agenda and "Coming up". |
| **Reminders** | Server-side reminder settings plus opt-in **phone notifications**: local notifications for interviews (a day and an hour before), assessments, follow-ups and a daily-goal nudge. Rebuilt every time the app opens. |
| **Profile** | Plan (Calendar, Inbox, Reminders), export applications to CSV (share sheet), open the web app, the privacy notice, account details, sign out, and **delete account** (password confirmation, as Google Play requires). |
| **Privacy (1.3.0)** | Sign-up asks for consent ("I'm 18 or older and agree to the privacy notice"). After sign-in, accounts that haven't agreed to the current notice see a privacy screen first (agree, sign out, or delete the account); the server answers `403 consent_required` until they do. Versions before 1.3.0 can't create accounts and are told to update. |

Production touches:
- floating tab bar with a sliding Signal pill and haptics;
- toasts;
- error and empty states with retry;
- offline screen that keeps your session;
- 20-second request timeouts;
- expired sessions sent back to sign-in with a notice;
- keyboard-safe forms (edge-to-edge);
- capped font scaling;
- accessibility labels;
- an error boundary;
- R8 minify and resource shrinking;
- release signing with your own upload key.

## Run on the Android emulator (development)

You need the web app running on your Mac (`npm run dev -- --port 3100` in the repo root), plus Android Studio's SDK and JDK 17.

```bash
cd mobile
npm install
export ANDROID_HOME=~/Library/Android/sdk
export JAVA_HOME=/Library/Java/JavaVirtualMachines/temurin-17.jdk/Contents/Home
npx expo run:android          # debug build + Metro
```

The default server is the live site (`extra.apiUrl` in `app.json`). For a local server, start Metro with
`EXPO_PUBLIC_API_URL=http://10.0.2.2:3100` (the emulator reaches your Mac at `10.0.2.2`), or change it
under **Server settings** on the sign-in screen.

## Build the installable release APK

```bash
cd mobile
npx expo prebuild --clean -p android     # only after changing app.json, icons or plugins
cd android && ./gradlew assembleRelease
# → android/app/build/outputs/apk/release/app-release.apk
```

The release APK embeds the JavaScript bundle, so no Metro server is needed. It's signed with your upload
key when these are set in `~/.gradle/gradle.properties` (they are on this Mac; the keystore lives in
`~/.jobtracker/android/upload-keystore.jks`, outside the repo):

```
JOBTRACKER_UPLOAD_STORE_FILE=/absolute/path/upload-keystore.jks
JOBTRACKER_UPLOAD_STORE_PASSWORD=…
JOBTRACKER_UPLOAD_KEY_ALIAS=jobtracker-upload
JOBTRACKER_UPLOAD_KEY_PASSWORD=…
```

**Back up that keystore and `gradle.properties` somewhere safe** (a password manager is ideal). Without them you
can't ship updates under the same signature, unless you enroll in Play App Signing.

`plugins/withReleaseSigning.js` wires this into the generated `android/` folder on every prebuild. It also
turns on R8 and limits native code to `armeabi-v7a, arm64-v8a, x86_64`.

For a Play Store bundle (`.aab`), use `./gradlew bundleRelease`, or EAS in the cloud with `npx eas-cli@latest build -p android --profile production` (see `eas.json`).

## Use it on your phone

1. Install `app-release.apk` (enable "Install unknown apps" for your file manager or browser).
2. Make sure the phone and your Mac are on the same Wi-Fi, and the web app is running.
3. On the sign-in screen tap **Server settings** and enter your Mac's address, e.g.
   `http://192.168.1.20:3100`. Find it with `ipconfig getifaddr en0`. The app checks that it's a JobTracker server before saving.

New installs default to the live site, https://jobtracker-kappa-rust.vercel.app (`extra.apiUrl` in `app.json`).
Plain HTTP stays allowed so the app can still point at a laptop or LAN server. To lock a build to HTTPS only,
build with `EXPO_PUBLIC_API_URL=https://your-domain npx expo prebuild --clean -p android`
(`plugins/withCleartextTraffic.js` then turns plain-HTTP traffic off).

## Branding

- **Launch animation** (`src/components/IntroAnimation.tsx`): on every cold start the J mark draws itself,
  the Signal dot lands and pings, and a caret sweeps in the wordmark (~1.9s, tap to skip, a plain fade
  with reduced motion). The native splash is deliberately blank (`assets/brand/splash-blank.png`) so the
  logo doesn't flash before it draws.

Brand files live in `assets/brand/`:
- `app-icon.png` is the launcher icon.
- `adaptive-foreground.png` is the adaptive-icon foreground, on `#0A0A0A`; it's also the themed-icon monochrome.
- `mark.png` is the splash image.
- `logo-tagline.png` is the sign-in header.
- `notification-icon.png` is the white-on-transparent status-bar icon.

Colours and helpers are in `src/theme.ts`. Text uses Inter Tight via `src/components/Typography.tsx`. Product icons
(same drawings as the web app) are in `src/components/BrandIcon.tsx`.

## Code map

```
App.tsx                  providers: safe area → error boundary → toasts → auth → navigator
src/api.ts               server address, token, fetch wrapper (timeouts, 401 handling), API types
src/auth.tsx             session, offline state, sign in/up/out, delete account
src/reminders.ts         local notification scheduling (opt-in)
src/navigation.tsx       stack + tabs, notification tap → application
src/nav.ts               typed route params + useNav()
src/useLoad.ts           load-on-focus hook with refresh and error state
src/components/          TabBar, ui kit (Button, Field, Sheet, Toast, DateStepper, …), Heatmap, BrandIcon
src/screens/             one file per screen
plugins/withReleaseSigning.js
```

`android/` is generated by `npx expo prebuild`; change native settings in `app.json` or the plugin, never by hand.
