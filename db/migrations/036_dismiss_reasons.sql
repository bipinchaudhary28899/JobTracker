-- Why a job in Job Finder was dismissed (src/lib/job-advice.ts has the wording). Optional. It's there to see what
-- the list gets wrong; no score is changed by it.
alter table openings add column dismiss_reason text
  check (dismiss_reason in ('too_senior', 'too_junior', 'wrong_stack', 'low_pay', 'location', 'company', 'not_a_match', 'other'));
