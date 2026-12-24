import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { withUser, type Tx } from "@/db";
import { ExperimentSchema, type StoredExperiment } from "@/lib/experiments";

// Application experiments (migration 024). experiments.ts works out the results; this stores them.

export type GroupOption = { id: string; label: string; experiment: string; running: boolean; assigned: number };

/** Every experiment, running ones first, with how many applications are in each group. */
export async function readExperiments(tx: Tx): Promise<StoredExperiment[]> {
  return (
    await tx.execute<StoredExperiment>(sql`
      select e.id, e.name, e.status, e.target, to_char(e.started_on, 'YYYY-MM-DD') as "startedOn",
             to_char(e.ended_on, 'YYYY-MM-DD') as "endedOn", e.conclusion,
             (select json_agg(json_build_object('id', g.id, 'label', g.label, 'details', g.details,
                       'assigned', (select count(*)::int from experiment_applications x where x.arm_id = g.id)) order by g.position)
              from experiment_arms g where g.experiment_id = e.id) as arms
      from experiments e order by e.status = 'running' desc, e.created_at desc`)
  ).rows;
}

/** The groups an application can go in, for forms. */
export async function groupOptions(tx: Tx): Promise<GroupOption[]> {
  return (await readExperiments(tx)).flatMap((e) =>
    e.arms.map((g) => ({ id: g.id, label: g.label, experiment: e.name, running: e.status === "running", assigned: g.assigned })));
}

/** Puts an application in a group, or takes it out of its experiment (null). */
export async function assignGroup(tx: Tx, applicationId: string, armId: string | null) {
  if (!armId) {
    await tx.execute(sql`delete from experiment_applications where application_id = ${applicationId}`);
    return;
  }
  await tx.execute(sql`
    insert into experiment_applications (application_id, arm_id) values (${applicationId}, ${armId})
    on conflict (application_id) do update set arm_id = excluded.arm_id, assigned_at = now()
      where experiment_applications.arm_id <> excluded.arm_id`);
}

const today = sql`(select (now() at time zone u.timezone)::date from users u where u.id = app_user_id())`;

export async function createExperiment(userId: string, input: unknown): Promise<string> {
  const v = ExperimentSchema.parse(input);
  return withUser(userId, async (tx) => {
    const r = await tx.execute<{ id: string }>(sql`
      insert into experiments (name, target, started_on) values (${v.name}, ${v.target}, ${today}) returning id`);
    const id = r.rows[0].id;
    for (const [i, g] of v.groups.entries()) await tx.execute(sql`
      insert into experiment_arms (experiment_id, label, details, position) values (${id}, ${g.label}, ${g.details}, ${i})`);
    return id;
  });
}

const EndSchema = z.object({ conclusion: z.preprocess((v) => v || null, z.string().trim().max(1000, "Keep it under 1,000 characters.").nullable()) });

/** Ends an experiment, keeping its result, with what the student took from it. */
export async function endExperiment(userId: string, id: string, input: unknown) {
  const v = EndSchema.parse(input);
  await withUser(userId, async (tx) => {
    const r = await tx.execute(sql`
      update experiments set status = 'ended', ended_on = coalesce(ended_on, ${today}), conclusion = ${v.conclusion} where id = ${id}`);
    if (!r.rowCount) throw new Error("Experiment not found.");
  });
}

export async function reopenExperiment(userId: string, id: string) {
  await withUser(userId, (tx) => tx.execute(sql`update experiments set status = 'running', ended_on = null where id = ${id}`));
}

/** Deletes an experiment and its groups. The applications stay. */
export async function deleteExperiment(userId: string, id: string) {
  await withUser(userId, (tx) => tx.execute(sql`delete from experiments where id = ${id}`));
}
