"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import {
  CalendarClock, ExternalLink, Loader2, Mail, Pencil, Plus, Trash2, UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { QuestionList } from "@/components/question-list";
import { useQuickActions } from "@/components/quick-actions";
import { RoundDialog } from "@/components/round-dialog";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Application } from "@/db/schema";
import { deleteInterviewRound, fetchApplicationDetail } from "@/lib/actions";
import { activityMeta, outcomeMeta, roundMeta, statusMeta } from "@/lib/constants";
import { syncQuestions } from "@/lib/interview-questions";

type App = Application & { portalName: string | null; resumeName: string | null; experimentGroupId: string | null };
type Detail = NonNullable<Awaited<ReturnType<typeof fetchApplicationDetail>>>;
type Round = Detail["rounds"][number];

const fmtDateTime = (ts: string | null, tz?: string) =>
  ts ? new Date(ts).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz }) : "Not scheduled";
const fmtDate = (d: string | null) =>
  d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—";

export function ApplicationDetail({
  app, onClose, onEdit,
}: { app: App | null; onClose: () => void; onEdit: (a: App) => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, start] = useTransition();
  const [roundForm, setRoundForm] = useState<{ round: Round | null } | null>(null);
  const { options } = useQuickActions();
  const group = options.groups.find((g) => g.id === app?.experimentGroupId);
  const appId = app?.id;

  const load = useCallback(() => {
    if (!appId) return;
    start(async () => {
      try {
        setDetail(await fetchApplicationDetail(appId));
      } catch {
        toast.error("Couldn't load this application. Check your connection and try again.");
      }
    });
  }, [appId]);

  // The parent keys this component by application id, so state starts fresh per application.
  useEffect(() => {
    load();
  }, [load]);

  if (!app) return null;
  const tz = detail?.timezone ?? "UTC";
  const rounds = detail?.rounds ?? [];
  const nextRound = rounds.find((r) => r.outcome === "scheduled" && r.scheduled_at && new Date(r.scheduled_at) > new Date());

  return (
    <Sheet open={!!app} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="gap-0 overflow-y-auto p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
        <SheetHeader className="border-b border-border p-5">
          <div className="flex items-start gap-3 pr-6">
            <div className="min-w-0 flex-1">
              <SheetTitle className="truncate text-lg">{app.company}</SheetTitle>
              <SheetDescription className="truncate">{app.title}{app.createdVia ? <span className="ml-2 rounded border border-primary/30 bg-primary/10 px-1 text-[10px] text-primary">logged by {app.createdVia}</span> : null}</SheetDescription>
            </div>
            <Button size="sm" variant="outline" onClick={() => onEdit(app)}><Pencil /> Edit</Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <StatusBadge status={app.status} />
            {app.portalName && <span className="rounded border border-border px-1.5 py-0.5">{app.portalName}</span>}
            {app.dateApplied && <span>Applied {fmtDate(app.dateApplied)}</span>}
            {nextRound && (
              <span className="flex items-center gap-1 text-amber-400">
                <CalendarClock className="size-3.5" /> {roundMeta(nextRound.round_type).short} · {fmtDateTime(nextRound.scheduled_at, tz)}
              </span>
            )}
          </div>
        </SheetHeader>

        <Tabs defaultValue={rounds.length || app.status.startsWith("interview") ? "interviews" : "overview"} key={app.id} className="p-5">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="interviews">Interviews {rounds.length ? `(${rounds.length})` : ""}</TabsTrigger>
            <TabsTrigger value="timeline">Timeline</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="mt-4 space-y-5">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <Item label="Role">{app.roleCategory ?? "—"}{app.jobLevel ? ` · ${app.jobLevel}` : ""}</Item>
              <Item label="Location">{app.location ?? "—"}{app.workMode ? ` · ${app.workMode}` : ""}</Item>
              <Item label="Salary">{app.salaryMinLpa || app.salaryMaxLpa ? `${app.salaryMinLpa ?? "?"}–${app.salaryMaxLpa ?? "?"} LPA` : "—"}</Item>
              <Item label="Experience">{app.experienceMin != null || app.experienceMax != null ? `${app.experienceMin ?? "?"}–${app.experienceMax ?? "?"} yrs` : "—"}</Item>
              <Item label="Resume sent">{app.resumeName ?? "—"}</Item>
              {group && <Item label="Experiment">{group.label}</Item>}
              <Item label="Next follow-up">{fmtDate(app.nextFollowUp)}</Item>
            </dl>
            {app.techStack.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {app.techStack.map((t) => <span key={t} className="rounded bg-secondary px-2 py-0.5 text-xs">{t}</span>)}
              </div>
            )}
            {(app.recruiterName || app.recruiterEmail || app.recruiterLinkedin) && (
              <div className="rounded-lg border border-border p-3 text-sm">
                <p className="mb-1.5 text-xs text-muted-foreground">Recruiter</p>
                <div className="flex flex-wrap items-center gap-3">
                  {app.recruiterName && <span className="flex items-center gap-1.5"><UserRound className="size-3.5" />{app.recruiterName}</span>}
                  {app.recruiterEmail && <a href={`mailto:${app.recruiterEmail}`} className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground"><Mail className="size-3.5" />{app.recruiterEmail}</a>}
                  {app.recruiterLinkedin && <a href={app.recruiterLinkedin} target="_blank" rel="noreferrer noopener" className="text-muted-foreground hover:text-foreground">LinkedIn ↗</a>}
                </div>
              </div>
            )}
            {app.notes && <Block label="Notes">{app.notes}</Block>}
            {app.description && <Block label="Job description">{app.description}</Block>}
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline"><Link href={`/salary?app=${app.id}`}>Add offer or ask</Link></Button>
              {app.jobUrl && <Button asChild size="sm" variant="outline"><a href={app.jobUrl} target="_blank" rel="noreferrer noopener">Job posting <ExternalLink /></a></Button>}
              {app.companyWebsite && <Button asChild size="sm" variant="ghost"><a href={app.companyWebsite} target="_blank" rel="noreferrer noopener">Company site <ExternalLink /></a></Button>}
            </div>
          </TabsContent>

          <TabsContent value="interviews" className="mt-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">Track every round, from screening to the final HR chat.</p>
              <Button size="sm" onClick={() => setRoundForm({ round: null })}><Plus /> Add round</Button>
            </div>
            {loading && !detail && <div className="flex justify-center py-8"><Loader2 className="animate-spin text-muted-foreground" /></div>}
            {detail && rounds.length === 0 && (
              <p className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
                No rounds yet. Add one when you get an OA link or an interview invite.
              </p>
            )}
            <ol className="space-y-2.5">
              {rounds.map((r, i) => {
                const o = outcomeMeta(r.outcome);
                return (
                  <li key={r.id} className="group rounded-lg border border-border p-3.5">
                    <div className="flex items-start gap-3">
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-secondary text-xs font-medium tabular-nums">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium">{r.title || roundMeta(r.round_type).label}</p>
                          <span className="rounded-full px-2 py-0.5 text-[11px]" style={{ background: `${o.color}1f`, color: o.color }}>{o.label}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {roundMeta(r.round_type).label} · {fmtDateTime(r.scheduled_at, tz)}
                          {r.difficulty ? <> · {"★".repeat(r.difficulty)}<span className="opacity-30">{"★".repeat(5 - r.difficulty)}</span></> : null}
                        </p>
                        {r.topics.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {r.topics.map((t) => <span key={t} className="rounded bg-secondary px-1.5 py-0.5 text-[11px]">{t}</span>)}
                          </div>
                        )}
                        {r.interviewer_name && (
                          <Small label="Interviewer">
                            {r.interviewer_name}{r.interviewer_role ? `, ${r.interviewer_role}` : ""}
                            {r.interviewer_linkedin && <> · <a href={r.interviewer_linkedin} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">LinkedIn</a></>}
                          </Small>
                        )}
                        {r.interviewer_notes && <Small label="About the interviewer">{r.interviewer_notes}</Small>}
                        <QuestionList questions={syncQuestions(r.questions, r.question_log)} />
                        {r.performance_notes && <Small label="How it went">{r.performance_notes}</Small>}
                        {r.feedback && <Small label="Feedback">{r.feedback}</Small>}
                        {r.next_steps && <Small label="Next">{r.next_steps}</Small>}
                      </div>
                      <div className="flex gap-0.5 opacity-60 group-hover:opacity-100">
                        <Button variant="ghost" size="icon" className="size-7" aria-label="Edit round" onClick={() => setRoundForm({ round: r })}><Pencil className="size-3.5" /></Button>
                        <Button
                          variant="ghost" size="icon" className="size-7" aria-label="Delete round"
                          onClick={async () => {
                            const res = await deleteInterviewRound(r.id);
                            if (res.ok) { toast.success("Round deleted"); load(); } else toast.error(res.error);
                          }}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </TabsContent>

          <TabsContent value="timeline" className="mt-4">
            {!detail ? (
              <div className="flex justify-center py-8"><Loader2 className="animate-spin text-muted-foreground" /></div>
            ) : (
              <ol className="relative ml-2 space-y-4 border-l border-border pl-5">
                {[
                  ...detail.events.map((e) => ({ at: e.changed_at, kind: "status" as const, label: `Moved to ${statusMeta(e.to_status).label}`, color: statusMeta(e.to_status).color })),
                  ...detail.activities.map((a) => ({ at: a.occurred_at, kind: "activity" as const, label: a.title, color: activityMeta(a.type).color })),
                ]
                  .sort((x, y) => new Date(y.at).getTime() - new Date(x.at).getTime())
                  .map((e, i) => (
                    <li key={i} className="relative">
                      <span className="absolute top-1.5 -left-[25px] size-2.5 rounded-full ring-4 ring-background" style={{ background: e.color }} />
                      <p className="text-sm">{e.label}</p>
                      <p className="text-xs text-muted-foreground">{fmtDateTime(e.at, tz)} · {e.kind === "status" ? "status" : "activity"}</p>
                    </li>
                  ))}
              </ol>
            )}
          </TabsContent>
        </Tabs>

        {roundForm && (
          <RoundDialog
            apps={[app]}
            round={roundForm.round && {
              id: roundForm.round.id, applicationId: app.id, roundType: roundForm.round.round_type, title: roundForm.round.title,
              at: roundForm.round.scheduled_at, outcome: roundForm.round.outcome, difficulty: roundForm.round.difficulty,
              topics: roundForm.round.topics, questions: roundForm.round.questions, questionLog: roundForm.round.question_log,
              performanceNotes: roundForm.round.performance_notes, feedback: roundForm.round.feedback, nextSteps: roundForm.round.next_steps,
              interviewerName: roundForm.round.interviewer_name, interviewerRole: roundForm.round.interviewer_role,
              interviewerLinkedin: roundForm.round.interviewer_linkedin, interviewerNotes: roundForm.round.interviewer_notes,
            }}
            tz={tz}
            onClose={() => setRoundForm(null)}
            onSaved={() => { setRoundForm(null); load(); }}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}
function Block({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm whitespace-pre-wrap">{children}</p>
    </div>
  );
}
function Small({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <p className="mt-2 text-xs whitespace-pre-wrap"><span className="text-muted-foreground">{label}: </span>{children}</p>
  );
}
