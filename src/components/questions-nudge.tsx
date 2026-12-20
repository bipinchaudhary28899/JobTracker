"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

const KEY = "jt-questions-nudge";
const SNOOZE_DAYS = 7;

const snoozed = () => {
  try {
    return Number(localStorage.getItem(KEY) || 0) > Date.now();
  } catch {
    return false;
  }
};
const noop = () => () => {};

/**
 * Dashboard nudge while application questions are unanswered: answering is optional, but with
 * every answer saved an AI agent applies without stopping to ask. "Later" hides it for a week.
 */
export function QuestionsNudge({ answered, total }: { answered: number; total: number }) {
  // Hidden on the server and until we know it isn't snoozed, so it never flashes.
  const hiddenNow = useSyncExternalStore(noop, snoozed, () => true);
  const [dismissed, setDismissed] = useState(false);
  if (hiddenNow || dismissed || answered >= total) return null;

  const later = () => {
    try {
      localStorage.setItem(KEY, String(Date.now() + SNOOZE_DAYS * 86_400_000));
    } catch {}
    setDismissed(true);
  };

  const left = total - answered;
  return (
    <section className="surface relative flex flex-col gap-3 rounded-xl border border-primary/30 p-4 sm:flex-row sm:items-center sm:gap-5">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary"><Sparkles className="size-4" /></span>
        <div className="min-w-0">
          <p className="font-medium">
            {answered === 0 ? "Answer the questions job forms ask, once" : `${left} application question${left === 1 ? "" : "s"} left`}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            CTC, notice period, relocation, years with each skill… With all of them answered, your AI agent fills every application without stopping to ask you.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <Progress value={Math.round((answered / total) * 100)} className="h-1.5 max-w-[200px]" />
            <span className="text-xs tabular-nums text-muted-foreground">{answered} of {total}</span>
          </div>
        </div>
      </div>
      <div className="flex shrink-0 gap-2 pl-12 sm:pl-0">
        <Button asChild size="sm"><Link href="/profile?tab=answers">Answer now</Link></Button>
        <Button size="sm" variant="ghost" onClick={later}>Later</Button>
      </div>
      <button type="button" aria-label="Hide for a week" onClick={later} className="absolute right-2 top-2 rounded p-1 text-muted-foreground hover:text-foreground sm:hidden">
        <X className="size-4" />
      </button>
    </section>
  );
}
