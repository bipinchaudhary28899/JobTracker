"use client";

import { useState, useTransition } from "react";
import { Check, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { saveCandidateProfile } from "@/lib/actions";
import { QUESTION_GROUPS, answerPatch, questionChecklist, type ChecklistItem } from "@/lib/application-questions";
import type { CandidateProfile, ProfilePatch } from "@/lib/candidate-profile";
import { cn } from "@/lib/utils";

/**
 * The questions application forms keep asking, with progress. Answering is optional; with all of
 * them answered, an AI agent filling forms never has to stop and ask.
 */
export function ApplicationQuestionsCard({ profile, onSaved }: {
  profile: CandidateProfile;
  onSaved: (patch: ProfilePatch) => void;
}) {
  const list = questionChecklist(profile);
  const [showAll, setShowAll] = useState(list.missing.length === 0);
  const percent = list.total ? Math.round((list.answered / list.total) * 100) : 100;
  const shown = showAll ? list.items : list.items.filter((i) => i.value === null);

  return (
    <section id="application-questions" className="surface rounded-xl border border-border p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-semibold"><Sparkles className="size-4 text-primary" /> Application questions</h2>
          <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
            What job forms keep asking. Answer them once, and your AI agent fills every application without stopping to ask you. Optional, and you can change any answer later.
          </p>
        </div>
        <div className="flex rounded-lg border border-border p-0.5 text-xs">
          {[{ all: false, label: `Unanswered (${list.missing.length})` }, { all: true, label: `All (${list.total})` }].map((t) => (
            <button
              key={t.label} type="button" onClick={() => setShowAll(t.all)}
              className={cn("rounded-md px-2.5 py-1 transition-colors", showAll === t.all ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <Progress value={percent} className="h-1.5 max-w-xs" />
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground tabular-nums">{list.answered} of {list.total}</span> answered
        </p>
      </div>

      {list.missing.length === 0 && !showAll ? (
        <p className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-sm text-emerald-300">
          All set: your AI agent has every answer it needs to apply without stopping.
        </p>
      ) : (
        <div className="mt-4 space-y-5">
          {QUESTION_GROUPS.map((g) => {
            const items = shown.filter((i) => i.group === g.key);
            if (!items.length) return null;
            return (
              <div key={g.key}>
                <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{g.label}</h3>
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {items.map((item) => <QuestionRow key={item.key} item={item} profile={profile} onSaved={onSaved} />)}
                </ul>
              </div>
            );
          })}
          {profile.skills.length === 0 && (
            <p className="text-xs text-muted-foreground">Add skills to your profile to get a &ldquo;years with each skill&rdquo; question for each one.</p>
          )}
        </div>
      )}
    </section>
  );
}

function QuestionRow({ item, profile, onSaved }: { item: ChecklistItem; profile: CandidateProfile; onSaved: (patch: ProfilePatch) => void }) {
  const [draft, setDraft] = useState(item.value ?? "");
  const [pending, start] = useTransition();
  const [seen, setSeen] = useState(item.value);
  if (seen !== item.value) {
    setSeen(item.value);
    setDraft(item.value ?? "");
  }

  const save = (value: string) => {
    if (value.trim() === (item.value ?? "")) return;
    if (item.kind === "number" && value.trim() !== "" && !Number.isFinite(Number(value))) return toast.error("Enter a number.");
    start(async () => {
      const patch = answerPatch(profile, item, value);
      const r = await saveCandidateProfile(patch);
      if (r.ok) onSaved(patch);
      else toast.error(Object.values(r.fieldErrors ?? {})[0]?.[0] ?? r.error);
    });
  };

  const answered = item.value !== null;
  return (
    <li className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <span className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border", answered ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-400" : "border-border")}>
          {answered && <Check className="size-2.5" />}
        </span>
        <div className="min-w-0">
          <p className="text-sm">{item.q}</p>
          {item.hint && <p className="text-[11px] text-muted-foreground">{item.hint}</p>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 pl-6 sm:w-[min(100%,340px)] sm:pl-0">
        {item.options ? (
          <div className="flex flex-wrap gap-1.5">
            {item.options.map((o) => {
              const on = (item.value ?? "").toLowerCase() === o.toLowerCase() || (item.value ?? "").toLowerCase().startsWith(`${o.toLowerCase()} `);
              return (
                <button
                  key={o} type="button" disabled={pending} onClick={() => save(o)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs transition-colors disabled:opacity-60",
                    on ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground",
                  )}
                >
                  {o}
                </button>
              );
            })}
            {item.value && !item.options.some((o) => item.value!.toLowerCase().startsWith(o.toLowerCase())) && (
              <span className="self-center text-xs text-muted-foreground" title={item.value}>{item.value.slice(0, 40)}</span>
            )}
          </div>
        ) : (
          <form className="flex w-full items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); save(draft); }}>
            <Input
              value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => save(draft)}
              inputMode={item.kind === "number" ? "decimal" : undefined}
              placeholder={item.placeholder ?? (item.kind === "number" ? "0" : "Your answer")}
              className="h-8 text-sm" maxLength={item.kind === "number" ? 12 : 300} aria-label={item.q}
            />
            {item.unit && <span className="shrink-0 text-xs text-muted-foreground">{item.unit}</span>}
          </form>
        )}
        {pending && <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />}
      </div>
    </li>
  );
}
