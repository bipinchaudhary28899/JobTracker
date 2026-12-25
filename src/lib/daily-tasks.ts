import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { withUser } from "@/db";
import { TASK_CADENCES, type DailyTask, type TasksPage } from "@/lib/daily-task-types";

// Daily tasks (migration 020): the student's own checklist of search habits and what got done
// each day. "Today" is the student's own day, in their timezone.

const blank = (v: unknown) => (v === "" || v === undefined ? null : v);

export const TaskSchema = z.object({
  title: z.string().trim().min(1, "Give the task a name.").max(120),
  details: z.preprocess(blank, z.string().trim().max(1000).nullable().optional()),
  target: z.coerce.number().int().min(1, "Target is at least 1.").max(200).optional(),
  unit: z.preprocess(blank, z.string().trim().max(40).nullable().optional()),
  cadence: z.enum(TASK_CADENCES.map((c) => c.key) as [string, ...string[]]).optional(),
});
export type TaskInput = z.infer<typeof TaskSchema>;

const Day = z.iso.date("Use YYYY-MM-DD.");

type Row = Omit<DailyTask, "week"> & { week: { day: string; count: number }[] | null };

/** The task list with progress for `day` (default: the student's today). */
export async function listTasks(userId: string, day?: string): Promise<TasksPage> {
  if (day) Day.parse(day);
  return withUser(userId, async (tx) => {
    const t = await tx.execute<{ today: string }>(sql`
      select to_char((now() at time zone u.timezone)::date, 'YYYY-MM-DD') as today from users u where u.id = ${userId}`);
    const today = t.rows[0]?.today ?? new Date().toISOString().slice(0, 10);
    const d = day ?? today;
    const r = await tx.execute<Row>(sql`
      select t.id, t.title, t.details, t.target, t.unit, t.cadence, t.position,
        coalesce(case t.cadence
          when 'daily' then (select l.done_count from daily_task_logs l where l.task_id = t.id and l.day = ${d}::date)
          when 'weekly' then (select sum(l.done_count) from daily_task_logs l
                              where l.task_id = t.id and l.day between date_trunc('week', ${d}::date)::date and ${d}::date)
          else (select sum(l.done_count) from daily_task_logs l where l.task_id = t.id)
        end, 0)::int as progress,
        coalesce((select l.done_count from daily_task_logs l where l.task_id = t.id and l.day = ${d}::date), 0)::int as "dayCount",
        (select l.note from daily_task_logs l where l.task_id = t.id and l.day = ${d}::date) as "dayNote",
        (select json_agg(json_build_object('day', to_char(g.day, 'YYYY-MM-DD'), 'count', coalesce(l.done_count, 0)) order by g.day)
           from generate_series(${d}::date - 6, ${d}::date, interval '1 day') as g(day)
           left join daily_task_logs l on l.task_id = t.id and l.day = g.day::date) as week,
        0 as streak
      from daily_tasks t
      where not t.archived
        -- A one-off shows until the day it gets done (and on that day), not before or after.
        and (t.cadence <> 'once' or (
          coalesce((select sum(l.done_count) from daily_task_logs l where l.task_id = t.id and l.day < ${d}::date), 0) < t.target
          and not exists (select 1 from daily_task_logs l where l.task_id = t.id and l.day > ${d}::date and l.done_count > 0)))
      order by t.position, t.created_at`);

    // Streaks for daily tasks: consecutive days meeting the target, ending today (or yesterday).
    const s = await tx.execute<{ id: string; day: string }>(sql`
      select l.task_id as id, to_char(l.day, 'YYYY-MM-DD') as day
      from daily_task_logs l join daily_tasks t on t.id = l.task_id
      where t.cadence = 'daily' and not t.archived and l.done_count >= t.target and l.day <= ${d}::date
        and l.day > ${d}::date - 400
      order by l.day desc`);
    const met = new Map<string, Set<string>>();
    for (const row of s.rows) (met.get(row.id) ?? met.set(row.id, new Set()).get(row.id)!).add(row.day);
    const minus = (iso: string, n: number) => {
      const x = new Date(iso + "T00:00:00Z");
      x.setUTCDate(x.getUTCDate() - n);
      return x.toISOString().slice(0, 10);
    };

    const tasks: DailyTask[] = r.rows.map((row) => {
      let streak = 0;
      const days = met.get(row.id);
      if (row.cadence === "daily" && days) {
        let i = days.has(d) ? 0 : 1;
        while (days.has(minus(d, i))) {
          streak++;
          i++;
        }
      }
      return { ...row, streak, week: row.week ?? [] };
    });

    const done = await tx.execute<{ id: string; title: string; doneOn: string }>(sql`
      select t.id, t.title, to_char(max(l.day), 'YYYY-MM-DD') as "doneOn"
      from daily_tasks t join daily_task_logs l on l.task_id = t.id
      where t.cadence = 'once' and not t.archived
      group by t.id, t.title, t.target
      having sum(l.done_count) >= t.target and max(l.day) < ${d}::date
      order by max(l.day) desc limit 20`);

    return { today, tasks, doneOnce: done.rows };
  });
}

/** The list for the day asked for. No day, one that doesn't exist, or one after the student's today gives today. */
export async function tasksFor(userId: string, asked?: string | null): Promise<TasksPage & { day: string }> {
  const day = Day.safeParse(asked).data;
  const data = await listTasks(userId, day);
  if (!day || day > data.today) return { ...(day ? await listTasks(userId) : data), day: data.today };
  return { ...data, day };
}

/** Adds a task (id null) or changes one (only the fields given). Returns the task id. */
export async function saveTask(userId: string, id: string | null, values: Record<string, unknown>): Promise<string> {
  const v = (id ? TaskSchema.partial() : TaskSchema).parse(values);
  return withUser(userId, async (tx) => {
    if (!id) {
      const r = await tx.execute<{ id: string }>(sql`
        insert into daily_tasks (title, details, target, unit, cadence, position)
        values (${v.title}, ${v.details ?? null}, ${v.target ?? 1}, ${v.unit ?? null}, ${v.cadence ?? "daily"},
                coalesce((select max(position) + 1 from daily_tasks where not archived), 0))
        returning id`);
      return r.rows[0].id;
    }
    const sets = [];
    if (v.title !== undefined) sets.push(sql`title = ${v.title}`);
    if (v.details !== undefined) sets.push(sql`details = ${v.details}`);
    if (v.target !== undefined) sets.push(sql`target = ${v.target}`);
    if (v.unit !== undefined) sets.push(sql`unit = ${v.unit}`);
    if (v.cadence !== undefined) sets.push(sql`cadence = ${v.cadence}`);
    if (sets.length) {
      const r = await tx.execute(sql`update daily_tasks set ${sql.join(sets, sql`, `)} where id = ${id}`);
      if (!r.rowCount) throw new Error("Task not found.");
    }
    return id;
  });
}

/** Hides a task. Its history stays (and comes back if the task is restored). */
export async function archiveTask(userId: string, id: string) {
  await withUser(userId, (tx) => tx.execute(sql`update daily_tasks set archived = true where id = ${id}`));
}

/** Moves a task up or down one place in the list. */
export async function moveTask(userId: string, id: string, dir: "up" | "down") {
  await withUser(userId, async (tx) => {
    const r = await tx.execute<{ id: string }>(sql`select id from daily_tasks where not archived order by position, created_at`);
    const ids = r.rows.map((x) => x.id);
    const i = ids.indexOf(id);
    const j = dir === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    for (const [pos, tid] of ids.entries()) await tx.execute(sql`update daily_tasks set position = ${pos} where id = ${tid}`);
  });
}

/**
 * Sets how many were done on `day` (0 clears it) and, when given, the note for that day.
 * A day after the student's today is refused.
 */
export async function logTask(userId: string, id: string, day: string, count: number, note?: string | null) {
  Day.parse(day);
  const n = z.number().int().min(0).max(1000).parse(count);
  const text = note === undefined ? undefined : z.string().trim().max(2000).nullable().parse(note || null);
  await withUser(userId, async (tx) => {
    const future = await tx.execute<{ future: boolean }>(sql`
      select ${day}::date > (now() at time zone u.timezone)::date as future from users u where u.id = ${userId}`);
    if (future.rows[0]?.future) throw new Error("That day hasn't happened yet.");
    if (text === undefined) {
      await tx.execute(sql`
        insert into daily_task_logs (task_id, day, done_count) values (${id}, ${day}::date, ${n})
        on conflict (task_id, day) do update set done_count = excluded.done_count`);
    } else {
      await tx.execute(sql`
        insert into daily_task_logs (task_id, day, done_count, note) values (${id}, ${day}::date, ${n}, ${text})
        on conflict (task_id, day) do update set done_count = excluded.done_count, note = excluded.note`);
    }
  });
}
