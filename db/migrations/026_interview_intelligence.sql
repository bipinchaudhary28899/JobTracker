-- Interview intelligence: who interviewed the student, and each question asked with its topic and how
-- the answer went. Shown on the Interviews screen, which works out weak topics from them.
--
-- question_log is a list of {question, topic, result, notes}; result is solved, partial, missed or null
-- (not rated). The existing `questions` text stays the plain list, one question per line, so the phone
-- app and the AI connector keep working. src/lib/interview-questions.ts keeps the two in step.
-- The tenant policy, trigger and grants from migration 004 already cover new columns.

alter table interview_rounds
  add column interviewer_name      text check (length(interviewer_name) <= 200),
  add column interviewer_role      text check (length(interviewer_role) <= 200),
  add column interviewer_linkedin  text check (length(interviewer_linkedin) <= 2000),
  add column interviewer_notes     text check (length(interviewer_notes) <= 5000),
  add column question_log          jsonb not null default '[]'
                                   check (jsonb_typeof(question_log) = 'array');
