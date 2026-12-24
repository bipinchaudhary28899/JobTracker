import "server-only";
import { randomUUID } from "node:crypto";
import { asc, eq, sql } from "drizzle-orm";
import { withUser, type Tx } from "@/db";
import {
  activities, applications, candidateProfiles, interviewRounds, notificationStates, portals, resumeVersions, statusEvents, users,
} from "@/db/schema";
import { BACKUP_VERSION, type Backup } from "@/lib/backup-schema";
import { reminderColumns, reminderSettingsOf } from "@/lib/reminder-settings";
import { profileFromRow, syncReferPageLinks } from "@/lib/profile";
import { readSalaryBackup, restoreSalary } from "@/lib/salary-server";

// Full-account backup and restore. Portal passwords (and their ciphertext) are
// never exported: the Drizzle portals table doesn't even map that column.

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export async function buildBackup(userId: string) {
  return withUser(userId, async (tx) => {
    const [u] = await tx.select().from(users).where(eq(users.id, userId));
    if (!u) throw new Error("User not found");
    const ps = await tx.select().from(portals).orderBy(asc(portals.createdAt));
    const rs = await tx.select().from(resumeVersions).orderBy(asc(resumeVersions.createdAt));
    const apps = await tx.select().from(applications).orderBy(asc(applications.createdAt));
    const rounds = await tx.select().from(interviewRounds).orderBy(asc(interviewRounds.createdAt));
    const events = await tx.select().from(statusEvents).orderBy(asc(statusEvents.changedAt));
    const acts = await tx.select().from(activities).orderBy(asc(activities.occurredAt));
    const states = await tx.select().from(notificationStates);
    const [profile] = await tx.select().from(candidateProfiles);
    const experiments = (await tx.execute<{ createdAt: string } & Record<string, unknown>>(sql`
      select e.name, e.target, e.status, to_char(e.started_on, 'YYYY-MM-DD') as "startedOn", to_char(e.ended_on, 'YYYY-MM-DD') as "endedOn",
             e.conclusion, e.created_at as "createdAt",
             (select json_agg(json_build_object('label', g.label, 'details', g.details, 'applicationIds',
                       coalesce((select json_agg(x.application_id) from experiment_applications x where x.arm_id = g.id), '[]'::json)) order by g.position)
              from experiment_arms g where g.experiment_id = e.id) as groups
      from experiments e order by e.created_at`)).rows;
    const counts = await tx.execute<{ metric: string; day: string; value: number }>(sql`
      select metric, to_char(day, 'YYYY-MM-DD') as day, value from visibility_counts order by day, metric`);
    return {
      app: "jobtracker",
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      account: { email: u.email, name: u.name },
      settings: {
        timezone: u.timezone,
        track: u.track,
        weeklyActivityGoal: u.weeklyActivityGoal,
        monthlyActivityGoal: u.monthlyActivityGoal,
        weeklyApplicationGoal: u.weeklyApplicationGoal,
        weeklyPortalGoal: u.weeklyPortalGoal,
        weeklyRecruiterGoal: u.weeklyRecruiterGoal,
        weeklyAssessmentGoal: u.weeklyAssessmentGoal,
        weeklyPrepGoal: u.weeklyPrepGoal,
        countedActivityTypes: u.countedActivityTypes,
        reminders: reminderSettingsOf(u),
      },
      portals: ps.map((p) => ({
        id: p.id, name: p.name, url: p.url, category: p.category, firstExplored: p.firstExplored, lastVisited: p.lastVisited,
        visits: p.visits, jobsDiscovered: p.jobsDiscovered, isFavorite: p.isFavorite, isPreset: p.isPreset, notes: p.notes,
        loginEmail: p.loginEmail, loginUsername: p.loginUsername, signInMethod: p.signInMethod, createdAt: iso(p.createdAt),
      })),
      resumeVersions: rs.map((r) => ({ id: r.id, name: r.name, focus: r.focus, createdAt: iso(r.createdAt) })),
      applications: apps.map((a) => ({
        id: a.id, portalId: a.portalId, resumeVersionId: a.resumeVersionId, company: a.company, title: a.title,
        roleCategory: a.roleCategory, jobLevel: a.jobLevel, description: a.description, jobUrl: a.jobUrl,
        companyWebsite: a.companyWebsite, location: a.location, workMode: a.workMode, employmentType: a.employmentType,
        experienceMin: a.experienceMin, experienceMax: a.experienceMax, salaryMinLpa: a.salaryMinLpa, salaryMaxLpa: a.salaryMaxLpa,
        techStack: a.techStack, dateApplied: a.dateApplied, status: a.status, statusUpdatedAt: iso(a.statusUpdatedAt),
        recruiterName: a.recruiterName, recruiterEmail: a.recruiterEmail, recruiterLinkedin: a.recruiterLinkedin,
        notes: a.notes, nextFollowUp: a.nextFollowUp, createdAt: iso(a.createdAt), updatedAt: iso(a.updatedAt),
      })),
      interviewRounds: rounds.map((r) => ({
        id: r.id, applicationId: r.applicationId, roundType: r.roundType, title: r.title, scheduledAt: iso(r.scheduledAt),
        outcome: r.outcome, difficulty: r.difficulty, topics: r.topics, questions: r.questions,
        performanceNotes: r.performanceNotes, feedback: r.feedback, nextSteps: r.nextSteps,
        interviewerName: r.interviewerName, interviewerRole: r.interviewerRole, interviewerLinkedin: r.interviewerLinkedin,
        interviewerNotes: r.interviewerNotes, questionLog: r.questionLog,
        createdAt: iso(r.createdAt), updatedAt: iso(r.updatedAt),
      })),
      statusEvents: events.map((e) => ({
        applicationId: e.applicationId, fromStatus: e.fromStatus, toStatus: e.toStatus, changedAt: iso(e.changedAt),
      })),
      activities: acts.map((a) => ({
        type: a.type, title: a.title, quantity: a.quantity, durationMinutes: a.durationMinutes, occurredAt: iso(a.occurredAt),
        applicationId: a.applicationId, portalId: a.portalId, interviewRoundId: a.interviewRoundId, isAuto: a.isAuto,
        createdAt: iso(a.createdAt),
      })),
      notificationStates: states.map((s) => ({
        key: s.key, readAt: iso(s.readAt), dismissedAt: iso(s.dismissedAt), snoozedUntil: iso(s.snoozedUntil),
      })),
      candidateProfile: profile ? profileFromRow(profile) : null,
      ...(await readSalaryBackup(tx)),
      experiments: experiments.map((e) => ({ ...e, createdAt: new Date(e.createdAt).toISOString() })),
      visibilityCounts: counts.rows,
    };
  });
}

async function insertChunked<T>(rows: T[], size: number, insert: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await insert(rows.slice(i, i + size));
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * Replaces all of the student's data with the backup, in one transaction: deletes
 * their rows, then inserts the backup with new ids and remapped references.
 * Settings are restored too (not name or email). Saved portal passwords can't be.
 */
export async function restoreBackup(userId: string, b: Backup) {
  return withUser(userId, async (tx: Tx) => {
    const me = sql`user_id = app_user_id()`;
    await tx.execute(sql`delete from notification_states where ${me}`);
    await tx.execute(sql`delete from activities where ${me}`);
    await tx.execute(sql`delete from interview_rounds where ${me}`);
    await tx.execute(sql`delete from status_events where ${me}`);
    await tx.execute(sql`delete from applications where ${me}`);
    await tx.execute(sql`delete from resume_versions where ${me}`);
    await tx.execute(sql`delete from portals where ${me}`);

    const ids = new Map<string, string>();
    const fresh = (old: string) => { const n = randomUUID(); ids.set(old, n); return n; };
    const ref = (old: string | null) => (old ? ids.get(old) ?? null : null);
    const at = (s: string) => new Date(s);
    const atOrNull = (s: string | null) => (s ? new Date(s) : null);

    await insertChunked(b.portals, 500, (chunk) => tx.insert(portals).values(chunk.map((p) => ({
      id: fresh(p.id), name: p.name, url: p.url, category: p.category, firstExplored: p.firstExplored,
      lastVisited: p.lastVisited, visits: p.visits, jobsDiscovered: p.jobsDiscovered, isFavorite: p.isFavorite,
      isPreset: p.isPreset, notes: p.notes, loginEmail: p.loginEmail, loginUsername: p.loginUsername,
      signInMethod: p.signInMethod, createdAt: at(p.createdAt),
    }))));
    await insertChunked(b.resumeVersions, 500, (chunk) => tx.insert(resumeVersions).values(chunk.map((r) => ({
      id: fresh(r.id), name: r.name, focus: r.focus, createdAt: at(r.createdAt),
    }))));
    await insertChunked(b.applications, 300, (chunk) => tx.insert(applications).values(chunk.map((a) => ({
      id: fresh(a.id), portalId: ref(a.portalId), resumeVersionId: ref(a.resumeVersionId), company: a.company, title: a.title,
      roleCategory: a.roleCategory, jobLevel: a.jobLevel, description: a.description, jobUrl: a.jobUrl,
      companyWebsite: a.companyWebsite, location: a.location, workMode: a.workMode, employmentType: a.employmentType,
      experienceMin: a.experienceMin, experienceMax: a.experienceMax, salaryMinLpa: a.salaryMinLpa, salaryMaxLpa: a.salaryMaxLpa,
      techStack: a.techStack, dateApplied: a.dateApplied, status: a.status, statusUpdatedAt: at(a.statusUpdatedAt),
      recruiterName: a.recruiterName, recruiterEmail: a.recruiterEmail, recruiterLinkedin: a.recruiterLinkedin,
      notes: a.notes, nextFollowUp: a.nextFollowUp, createdAt: at(a.createdAt), updatedAt: at(a.updatedAt),
    }))));

    // The insert trigger logged each application as a status change "now"; use the backup's history instead.
    await tx.execute(sql`delete from status_events where ${me}`);
    const withHistory = new Set(b.statusEvents.map((e) => e.applicationId));
    const events = [
      ...b.statusEvents.map((e) => ({ applicationId: ids.get(e.applicationId)!, fromStatus: e.fromStatus, toStatus: e.toStatus, changedAt: at(e.changedAt) })),
      ...b.applications.filter((a) => !withHistory.has(a.id))
        .map((a) => ({ applicationId: ids.get(a.id)!, fromStatus: null, toStatus: a.status, changedAt: at(a.statusUpdatedAt) })),
    ];
    await insertChunked(events, 1000, (chunk) => tx.insert(statusEvents).values(chunk));

    await insertChunked(b.interviewRounds, 300, (chunk) => tx.insert(interviewRounds).values(chunk.map((r) => ({
      id: fresh(r.id), applicationId: ids.get(r.applicationId)!, roundType: r.roundType, title: r.title,
      scheduledAt: atOrNull(r.scheduledAt), outcome: r.outcome, difficulty: r.difficulty, topics: r.topics,
      questions: r.questions, performanceNotes: r.performanceNotes, feedback: r.feedback, nextSteps: r.nextSteps,
      interviewerName: r.interviewerName, interviewerRole: r.interviewerRole, interviewerLinkedin: r.interviewerLinkedin,
      interviewerNotes: r.interviewerNotes, questionLog: r.questionLog,
      createdAt: at(r.createdAt),
    }))));
    await insertChunked(b.activities, 1000, (chunk) => tx.insert(activities).values(chunk.map((a) => ({
      type: a.type, title: a.title, quantity: a.quantity, durationMinutes: a.durationMinutes, occurredAt: at(a.occurredAt),
      applicationId: ref(a.applicationId), portalId: ref(a.portalId), interviewRoundId: ref(a.interviewRoundId),
      isAuto: a.isAuto, createdAt: at(a.createdAt),
    }))));
    // Reminder keys embed application / round ids: point them at the new ones.
    const states = new Map(b.notificationStates.map((s) => [s.key.replace(UUID_RE, (m) => ids.get(m.toLowerCase()) ?? m), s]));
    await insertChunked([...states.entries()], 1000, (chunk) => tx.insert(notificationStates).values(chunk.map(([key, s]) => ({
      key, readAt: atOrNull(s.readAt), dismissedAt: atOrNull(s.dismissedAt), snoozedUntil: atOrNull(s.snoozedUntil),
    }))));

    // Deleting the applications emptied the groups. A backup from before experiments leaves the experiments themselves alone.
    if (b.experiments) {
      await tx.execute(sql`delete from experiments where ${me}`);
      for (const e of b.experiments) {
        const made = await tx.execute<{ id: string }>(sql`
          insert into experiments (name, target, status, started_on, ended_on, conclusion, created_at)
          values (${e.name}, ${e.target}, ${e.status}, ${e.startedOn}, ${e.endedOn}, ${e.conclusion}, ${e.createdAt}) returning id`);
        for (const [i, g] of e.groups.entries()) {
          const arm = await tx.execute<{ id: string }>(sql`
            insert into experiment_arms (experiment_id, label, details, position) values (${made.rows[0].id}, ${g.label}, ${g.details}, ${i}) returning id`);
          await insertChunked(g.applicationIds, 500, (chunk) => tx.execute(sql`
            insert into experiment_applications (application_id, arm_id)
            values ${sql.join(chunk.map((a) => sql`(${ids.get(a)!}, ${arm.rows[0].id})`), sql`, `)}`));
        }
      }
    }

    // Older backups have no profile: leave the current one alone. A backup taken before
    // the profile was filled in (null) clears it, like every other table.
    if (b.candidateProfile) {
      const cp = b.candidateProfile;
      await tx.insert(candidateProfiles).values({ userId, ...cp, updatedAt: new Date() })
        .onConflictDoUpdate({ target: candidateProfiles.userId, set: { ...cp, updatedAt: new Date() } });
    } else if (b.candidateProfile === null) {
      await tx.execute(sql`delete from candidate_profiles where ${me}`);
    }
    await syncReferPageLinks(tx);

    await restoreSalary(tx, b, ids);
    // Older backups don't have these either: keep what's there.
    if (b.visibilityCounts) {
      await tx.execute(sql`delete from visibility_counts where ${me}`);
      await insertChunked(b.visibilityCounts, 1000, (chunk) => tx.execute(sql`
        insert into visibility_counts (metric, day, value)
        values ${sql.join(chunk.map((c) => sql`(${c.metric}, ${c.day}::date, ${c.value})`), sql`, `)}
        on conflict do nothing`));
    }

    const st = b.settings;
    await tx.update(users).set({
      timezone: st.timezone, track: st.track, weeklyActivityGoal: st.weeklyActivityGoal,
      monthlyActivityGoal: st.monthlyActivityGoal, weeklyApplicationGoal: st.weeklyApplicationGoal,
      weeklyPortalGoal: st.weeklyPortalGoal, weeklyRecruiterGoal: st.weeklyRecruiterGoal,
      weeklyAssessmentGoal: st.weeklyAssessmentGoal, weeklyPrepGoal: st.weeklyPrepGoal,
      countedActivityTypes: st.countedActivityTypes, ...(st.reminders ? reminderColumns(st.reminders) : {}),
    }).where(eq(users.id, userId));

    return {
      applications: b.applications.length, interviewRounds: b.interviewRounds.length, activities: b.activities.length,
      portals: b.portals.length, resumeVersions: b.resumeVersions.length, statusEvents: events.length,
      notificationStates: states.size,
    };
  });
}
