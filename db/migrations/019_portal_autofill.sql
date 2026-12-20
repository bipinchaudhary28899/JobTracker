-- Saved-login autofill from the Chrome extension.
--
-- login_origin: the sign-in page's origin ("https://nvidia.wd5.myworkdayjobs.com"), for portals
-- whose account lives on a different site than the portal link (a careers page on the company
-- domain, the account on Workday). The extension only ever gets the login whose portal link or
-- login_origin is on the tab's own site.
--
-- Two new security log events: a saved password was sent to the extension to fill a sign-in
-- page, and the extension saved a password it generated on a create-account page.

alter table portals
  add column login_origin text check (char_length(login_origin) <= 300);

alter table access_log drop constraint access_log_event_check;
alter table access_log add constraint access_log_event_check check (event in (
  'sign_up', 'sign_in', 'google_sign_in', 'app_sign_in',
  'consent_given', 'nominee_changed', 'data_exported', 'account_deleted',
  'portal_login_filled', 'portal_password_saved'));
