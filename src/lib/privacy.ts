// Privacy notice facts shared by the notice page, the consent step, Settings and the mobile API.
// The full notice text lives in src/components/privacy-notice.tsx.

/**
 * The date the current notice took effect. Bump it when the notice changes in a way people must
 * agree to again (new kinds of data, new purposes, new recipients): everyone is asked once more.
 * A second notice on the same day gets ".2". Versions must sort as text: wrap_year() and
 * the admin panel's admin_may_count() compare them.
 */
export const PRIVACY_NOTICE_VERSION = "2026-12-31";
export const PRIVACY_NOTICE_DATE = "31 December 2026";
export const PRIVACY_NOTICE_DATE_HI = "31 दिसंबर 2026";

/** What is new in this version, for people who agreed to an earlier one. Rewrite it with every new version. */
export const PRIVACY_NOTICE_CHANGES =
  "the people who run JobTracker can now see how your job search is going, in numbers: how many applications, callbacks, interviews and offers you have, and how active you are. They never see your companies, roles, notes, salaries or passwords there. If you last agreed before 28 December: you can also keep your own LinkedIn posts here, with their numbers and your drafts. Other users never see them. We also work out your totals for the year to show how it compares with other users in December. Others never see your name or your numbers. The notice also lists your resumes and their earlier versions, salary offers, daily tasks, LinkedIn and Naukri numbers, and interviewers you add. Nobody new receives your data.";

/** How fast we promise to answer a privacy request. The DPDP Rules allow at most 90 days. */
export const RESPONSE_DAYS = 30;

/** MeitY's site lists the Data Protection Board of India's current complaint address. */
export const BOARD_URL = "https://www.meity.gov.in";

/** Who runs JobTracker and how to reach them about privacy. Set on the server (see README). */
export function privacyContact() {
  const email = process.env.PRIVACY_CONTACT_EMAIL?.trim() || null;
  const operator = process.env.PRIVACY_OPERATOR_NAME?.trim() || null;
  return { email, operator };
}

export const hasCurrentConsent = (version: string | null | undefined) => version === PRIVACY_NOTICE_VERSION;

/** Labels for the security log shown in Settings > Privacy. */
export const ACCESS_EVENT_LABELS: Record<string, string> = {
  sign_up: "Account created",
  sign_in: "Signed in on the web",
  google_sign_in: "Signed in with Google",
  app_sign_in: "Signed in on the Android app",
  consent_given: "Agreed to the privacy notice",
  nominee_changed: "Nominee changed",
  data_exported: "Downloaded a backup",
  account_deleted: "Account deleted",
  portal_login_filled: "Saved portal login filled by the Chrome extension",
  portal_password_saved: "Portal password generated and saved by the Chrome extension",
};
