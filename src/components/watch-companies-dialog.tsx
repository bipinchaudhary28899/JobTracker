"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { changeWatchlistAction } from "@/lib/openings-actions";
import { safe } from "@/lib/safe-call";

export type WatchItem = { name: string; group: string; url: string; watched: boolean; checked: boolean; note: string | null };

/** Choose which companies' career sites are read. `onAdded` runs after saving when there's something new to check. */
export function WatchCompaniesDialog({ open, onOpenChange, items, onAdded }: {
  open: boolean; onOpenChange: (open: boolean) => void; items: WatchItem[]; onAdded: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-2xl">
        {/* Mounted per opening, so it always starts from what's saved. */}
        {open && <Picker items={items} onAdded={onAdded} close={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Picker({ items, onAdded, close }: { items: WatchItem[]; onAdded: () => void; close: () => void }) {
  const router = useRouter();
  const [chosen, setChosen] = useState(() => new Set(items.filter((i) => i.watched).map((i) => i.name)));
  const [q, setQ] = useState("");
  const [saving, start] = useTransition();
  const groups = useMemo(() => {
    const find = q.trim().toLowerCase();
    const m = new Map<string, WatchItem[]>();
    for (const i of items) if (!find || i.name.toLowerCase().includes(find)) m.set(i.group, [...(m.get(i.group) ?? []), i]);
    return [...m];
  }, [items, q]);
  const set = (names: string[], on: boolean) => setChosen((prev) => {
    const next = new Set(prev);
    for (const n of names) if (on) next.add(n); else next.delete(n);
    return next;
  });
  const add = items.filter((i) => !i.watched && chosen.has(i.name));
  const remove = items.filter((i) => i.watched && !chosen.has(i.name));

  const save = () => start(async () => {
    const r = await safe(changeWatchlistAction({ add: add.map((i) => i.name), remove: remove.map((i) => i.name) }));
    if (!r.ok) return void toast.error(r.error ?? "That didn't save.");
    close();
    router.refresh();
    if (add.some((i) => i.checked)) onAdded();
    else toast.success("Saved");
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>Companies to watch</DialogTitle>
        <DialogDescription>JobTracker reads the career sites of the ones you choose. A few sites can&apos;t be read automatically; those are marked, and you get a link to open them.</DialogDescription>
      </DialogHeader>
      <div className="flex items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a company" aria-label="Find a company" />
        <Button variant="outline" onClick={() => set(items.map((i) => i.name), chosen.size < items.length)}>{chosen.size < items.length ? "Choose all" : "Clear all"}</Button>
      </div>
      <div className="-mx-1 min-h-0 flex-1 space-y-5 overflow-y-auto px-1">
        {groups.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No company by that name on the list.</p>}
        {groups.map(([group, list]) => {
          const all = list.every((i) => chosen.has(i.name));
          return (
            <section key={group} aria-label={group}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-medium">{group}</h3>
                <button type="button" className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" onClick={() => set(list.map((i) => i.name), !all)}
                  aria-label={`${all ? "Clear" : "Choose"} all in ${group}`}>{all ? "Clear" : "Choose all"}</button>
              </div>
              <ul className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-2">
                {list.map((i) => (
                  <li key={i.name}>
                    <label className="flex cursor-pointer items-start gap-2 text-sm">
                      <Checkbox className="mt-0.5" checked={chosen.has(i.name)} onCheckedChange={(on) => set([i.name], on === true)} />
                      <span className="min-w-0">{i.name}{!i.checked && <span className="block text-xs text-muted-foreground">Open yourself. {i.note}</span>}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      <DialogFooter className="items-center sm:justify-between">
        <p className="text-sm text-muted-foreground"><span className="tabular-nums">{chosen.size}</span> chosen</p>
        <Button onClick={save} disabled={saving || (!add.length && !remove.length)}>
          {saving && <Loader2 className="animate-spin" />} {add.some((i) => i.checked) ? "Save and check now" : "Save"}
        </Button>
      </DialogFooter>
    </>
  );
}
