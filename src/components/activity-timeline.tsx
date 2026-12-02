"use client";

import { useMemo, useOptimistic, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useQuickActions } from "@/components/quick-actions";
import { Button } from "@/components/ui/button";
import { deleteActivity } from "@/lib/actions";
import { ACTIVITY_TYPES, activityMeta } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { safe } from "@/lib/safe-call";

type Item = {
  id: string; type: string; title: string; quantity: number; duration_minutes: number | null;
  occurred_at: string; is_auto: boolean; day: string; portal_name: string | null; company: string | null;
};

function dayLabel(day: string, today: string) {
  const diff = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return new Date(day + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: diff > 300 ? "numeric" : undefined, timeZone: "UTC" });
}

export function ActivityTimeline({ items, today, counted }: { items: Item[]; today: string; counted: string[] }) {
  const { openActivity } = useQuickActions();
  const [type, setType] = useState("");
  const [, start] = useTransition();
  const [list, removeLocal] = useOptimistic(items, (s, id: string) => s.filter((x) => x.id !== id));

  const groups = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const it of list) if (!type || it.type === type) m.set(it.day, [...(m.get(it.day) ?? []), it]);
    return [...m.entries()];
  }, [list, type]);

  const contribution = (it: Item) => (["applied", "saved_job"].includes(it.type) ? it.quantity : 1);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Activity log</h1>
          <p className="text-sm text-muted-foreground">Everything here feeds your heatmap. Applications are logged automatically.</p>
        </div>
        <Button onClick={() => openActivity()}><Plus /> Log activity</Button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {[{ key: "", short: "All", color: "transparent" }, ...ACTIVITY_TYPES].map((a) => (
          <button
            key={a.key || "all"}
            onClick={() => setType(a.key)}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
              type === a.key ? "border-transparent bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {a.key && <span className="size-1.5 rounded-full" style={{ background: a.color }} />}
            {a.short}
          </button>
        ))}
      </div>

      {groups.length === 0 && (
        <p className="py-16 text-center text-sm text-muted-foreground">No activity yet. Log what you did today to start your streak.</p>
      )}

      {groups.map(([day, its]) => {
        const total = its.filter((i) => counted.includes(i.type)).reduce((s, i) => s + contribution(i), 0);
        return (
          <section key={day}>
            <div className="sticky top-14 z-10 -mx-1 flex items-center justify-between bg-background/85 px-1 py-2 backdrop-blur lg:top-0">
              <h2 className="text-sm font-medium">{dayLabel(day, today)}</h2>
              <span className="text-xs text-muted-foreground">{total} contribution{total === 1 ? "" : "s"}</span>
            </div>
            <ol className="relative ml-2 border-l border-border">
              {its.map((it) => {
                const meta = activityMeta(it.type);
                const isCounted = counted.includes(it.type);
                return (
                  <li key={it.id} className={cn("group relative py-2.5 pl-6", !isCounted && "opacity-55")}>
                    <span className="absolute top-4 -left-[5px] size-2.5 rounded-full ring-4 ring-background" style={{ background: meta.color }} />
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm">{it.title}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {new Date(it.occurred_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                          {" · "}{meta.short}
                          {it.duration_minutes ? ` · ${it.duration_minutes} min` : ""}
                          {it.portal_name && !it.title.includes(it.portal_name) ? ` · ${it.portal_name}` : ""}
                          {it.is_auto ? " · auto" : ""}
                          {!isCounted ? " · not counted" : ""}
                        </p>
                      </div>
                      {!it.is_auto && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                          aria-label="Delete activity"
                          onClick={() =>
                            start(async () => {
                              removeLocal(it.id);
                              const r = await safe(deleteActivity(it.id));
                              if (r.ok) toast.success("Activity removed");
                              else toast.error(r.error);
                            })
                          }
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
      {list.length >= 250 && <p className="text-center text-xs text-muted-foreground">Showing your latest 250 activities.</p>}
    </div>
  );
}
