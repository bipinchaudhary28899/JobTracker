-- Openings: more career sites JobTracker can read (src/lib/job-boards.ts); keep the list of names
-- the same as ATS_KINDS. And when a job stops being listed on its company's site, so the page
-- shows only what's open today; and why a site wasn't read in the last check. No rows are changed.

alter table portals drop constraint if exists portals_ats_check;
alter table portals add constraint portals_ats_check check (ats in (
  'greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workday', 'amazon', 'atlassian', 'eightfold',
  'google', 'pcsx', 'apple', 'ibm', 'oracle', 'rippling', 'talentbrew', 'mynexthire', 'snap', 'juspay', 'makemytrip', 'zerodha', 'urbancompany', 'jio', 'pega', 'dynatrace'
));

alter table openings add column closed_at timestamptz;
alter table portals add column check_error text;
