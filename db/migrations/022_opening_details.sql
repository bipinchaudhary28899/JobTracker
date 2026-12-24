-- What each opening asks for, so openings can be scored against the student's profile and resumes.
--
-- description:        the posting's text, as the company's board gives it.
-- facts:              what was read from it (skills, years, conditions), so the list doesn't load every
--                     description. Worked out again when src/lib/job-match.ts raises FACTS_VERSION.
-- details_checked_at: when the description was last looked for, so boards that need one request per
--                     job (Workday, SmartRecruiters, Eightfold) aren't asked again and again.

alter table openings
  add column description        text check (char_length(description) <= 20000),
  add column facts              jsonb check (pg_column_size(facts) <= 16384),
  add column details_checked_at timestamptz;
