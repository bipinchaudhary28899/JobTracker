import { sql } from "drizzle-orm";
import { ROUND_KEYS, ROUND_LIBRARY, type RoundCategory } from "@/lib/tracks";

const inList = (keys: readonly string[]) => sql.join(keys.map((k) => sql`${k}`), sql`, `);
const rounds = (...cats: RoundCategory[]) => inList(ROUND_KEYS.filter((k) => cats.includes(ROUND_LIBRARY[k].category)));

/**
 * Every stage an application reached, as (application_id, to_status, changed_at): its status history,
 * plus the rounds logged on it. A round added to an application that is already closed doesn't move its
 * status, so counting from the status history alone would miss that interview or assessment.
 * A round counts from its own date, or from the day it was logged when it is still to come.
 */
export const STAGE_EVENTS = sql`(
  select application_id, to_status, changed_at from status_events
  union all
  select application_id,
         case when round_type in (${rounds("screen")}) then 'recruiter_contacted'
              when round_type in (${rounds("assessment")}) then 'online_assessment'
              when outcome = 'scheduled' then 'interview_scheduled'
              else 'interview_completed' end,
         least(scheduled_at, created_at)
  from interview_rounds where outcome <> 'cancelled'
) stage_events`;
