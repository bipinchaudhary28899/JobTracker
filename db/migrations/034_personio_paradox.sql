-- Openings: two more kinds of career site JobTracker can read, Personio (DocuWare) and Paradox
-- (Avalara). Keep the list of names the same as ATS_KINDS in src/lib/job-boards.ts. No rows are changed.

alter table portals drop constraint if exists portals_ats_check;
alter table portals add constraint portals_ats_check check (ats in (
  'greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workday', 'amazon', 'atlassian', 'eightfold',
  'google', 'pcsx', 'apple', 'ibm', 'oracle', 'rippling', 'talentbrew', 'mynexthire', 'snap', 'juspay', 'makemytrip', 'zerodha', 'urbancompany', 'jio', 'pega', 'dynatrace',
  'personio', 'paradox'
));
