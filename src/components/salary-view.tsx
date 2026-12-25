"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { ExternalLink, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/native-select";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveCandidateProfile, type ActionResult } from "@/lib/actions";
import { safe } from "@/lib/safe-call";
import {
  MIN_POSTED, OUTCOME_LABEL, TALK_KINDS, bestOffer, hike, hikeText, isStale, lpaText, negotiations, placeIn, postedPay, rangeRows,
  salaryFindings, talkLabel,
  type Benchmark, type Negotiation, type Outcome, type RangeRow, type SalaryApp, type SalaryData, type Talk, type TalkKind,
} from "@/lib/salary";
import { deleteBenchmarkAction, deleteTalkAction, saveBenchmarkAction, saveTalkAction } from "@/lib/salary-actions";
import { cn } from "@/lib/utils";

const fmtDay = (d: string) =>
  new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const span = (low: number, high: number) => (low === high ? lpaText(low) : `₹${low}–${high} LPA`);

type TalkForm = { talk: Talk | null; appId: string | null };

/** Salary: current and expected CTC, how they compare with the market, and every pay negotiation. */
export function SalaryView({ data: d, openFor }: { data: SalaryData; openFor: string | null }) {
  const [talkForm, setTalkForm] = useState<TalkForm | null>(openFor ? { talk: null, appId: openFor } : null);
  const [benchForm, setBenchForm] = useState<Benchmark | "new" | null>(null);
  const [numbers, setNumbers] = useState(false);
  const { ns, posted, best, rows, findings } = useMemo(() => {
    const list = negotiations(d);
    return { ns: list, posted: postedPay(d.apps, d.expected), best: bestOffer(list), rows: rangeRows(d), findings: salaryFindings(d) };
  }, [d]);
  const wanted = hike(d.current, d.expected);
  const closeTalk = () => {
    setTalkForm(null);
    // So that reloading the page doesn't open the form again.
    if (openFor) window.history.replaceState(null, "", "/salary");
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Salary</h1>
          <p className="text-sm text-muted-foreground">What you earn, what you want, and what companies offer. Only you can see this.</p>
        </div>
        <Button onClick={() => setTalkForm({ talk: null, appId: null })}><Plus /> Add offer or ask</Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Current CTC" value={d.current} note={<EditNumbers onClick={() => setNumbers(true)} text={d.current === null ? "Add it" : "Edit"} />} />
        <Tile label="Expected CTC" value={d.expected}
          note={d.expected === null ? <EditNumbers onClick={() => setNumbers(true)} text="Add it" /> : d.current === 0 ? "Your first salary" : wanted === null ? "Add your current CTC to see the hike" : `${hikeText(wanted)} than now`.replace("the same than now", "Same as now")} />
        <Tile label="Best offer" value={best?.offer?.ctc ?? null}
          note={best ? `${best.app.company}${best.hike === null ? "" : `, ${best.hike === 0 ? "same as now" : `${hikeText(best.hike)} than now`}`}` : "No offer added yet"} />
        <Tile label="Typical posted maximum" value={posted?.typical ?? null}
          note={posted ? `Median of ${posted.count} jobs you track` : `Needs ${MIN_POSTED} jobs with posted pay`} />
      </div>

      <section className="surface rounded-xl border border-border p-5" aria-labelledby="compare-title">
        <h2 id="compare-title" className="font-semibold">How your number compares</h2>
        {findings.length > 0 && (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{findings.map((f) => <li key={f}>{f}</li>)}</ul>
        )}
        {rows.length ? <RangeChart rows={rows} current={d.current} expected={d.expected} /> : (
          <p className="mt-2 text-sm text-muted-foreground">Add an offer or a benchmark to compare your expected CTC with it.</p>
        )}
      </section>

      <section aria-labelledby="talks-title" className="space-y-3">
        <h2 id="talks-title" className="font-semibold">Offers and negotiations</h2>
        {ns.length ? (
          <ul className="grid items-start gap-3 lg:grid-cols-2 [&>*]:min-w-0">
            {ns.map((n) => (
              <NegotiationCard key={n.app.id} n={n} onAdd={() => setTalkForm({ talk: null, appId: n.app.id })}
                onEdit={(talk) => setTalkForm({ talk, appId: n.app.id })} />
            ))}
          </ul>
        ) : (
          <p className="surface rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
            Nothing yet. When a recruiter asks for your number or makes an offer, add it here so the whole negotiation stays in one place.
          </p>
        )}
      </section>

      <section aria-labelledby="bench-title" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="bench-title" className="font-semibold">Benchmarks</h2>
            <p className="text-sm text-muted-foreground">Pay figures you looked up on sites like AmbitionBox, Glassdoor or Levels.fyi, or heard from someone inside.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setBenchForm("new")}><Plus /> Add benchmark</Button>
        </div>
        {d.benchmarks.length > 0 && (
          <ul className="surface divide-y divide-border rounded-xl border border-border">
            {d.benchmarks.map((b) => <BenchmarkRow key={b.id} b={b} d={d} onEdit={() => setBenchForm(b)} />)}
          </ul>
        )}
      </section>

      {talkForm && <TalkDialog form={talkForm} apps={d.apps} today={d.today} onClose={closeTalk} />}
      {benchForm && <BenchmarkDialog b={benchForm === "new" ? null : benchForm} today={d.today} onClose={() => setBenchForm(null)} />}
      {numbers && <NumbersDialog d={d} onClose={() => setNumbers(false)} />}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: number | null; note: React.ReactNode }) {
  return (
    <div className="surface rounded-xl border border-border p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums sm:text-2xl">{value === null ? "—" : lpaText(value)}</p>
      <div className="mt-1 text-xs text-muted-foreground">{note}</div>
    </div>
  );
}
function EditNumbers({ onClick, text }: { onClick: () => void; text: string }) {
  return <button type="button" onClick={onClick} className="font-medium text-primary hover:underline">{text}<span className="sr-only"> current and expected CTC</span></button>;
}

// ---------------------------------------------------------------- comparison chart

// Offers against the market: two hues that stay apart for colour-blind readers in both themes.
const OFFER = "bg-[#0b7f49] dark:bg-[#22b262]", MARKET = "bg-[#2566c8] dark:bg-[#3f8fe8]";

/** Pay ranges on one scale from zero, with lines for the student's current and expected CTC. */
function RangeChart({ rows, current, expected }: { rows: RangeRow[]; current: number | null; expected: number | null }) {
  const top = Math.max(...rows.map((r) => r.high), current ?? 0, expected ?? 0) * 1.05;
  const step = [1, 2, 5, 10, 20, 50, 100, 200].find((s) => top / s <= 6) ?? 500;
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);
  const at = (n: number) => `${(n / top) * 100}%`;
  const lines = [{ n: current, cls: "border-muted-foreground border-dashed" }, { n: expected, cls: "border-foreground" }];
  const kinds = new Set(rows.map((r) => (r.kind === "offer" ? "offer" : "market")));
  return (
    <figure className="mt-5">
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {kinds.has("offer") && <span className="flex items-center gap-1.5"><i className={cn("size-2.5 rounded-full", OFFER)} />Offer</span>}
        {kinds.has("market") && <span className="flex items-center gap-1.5"><i className={cn("h-2 w-4 rounded-sm", MARKET)} />Market range, notch at the typical figure</span>}
        {current !== null && <span className="flex items-center gap-1.5"><i className="h-3 border-l-2 border-dashed border-muted-foreground" />Current {lpaText(current)}</span>}
        {expected !== null && <span className="flex items-center gap-1.5"><i className="h-3 border-l-2 border-foreground" />Expected {lpaText(expected)}</span>}
      </figcaption>
      <ul className="mt-3">
        {rows.map((r) => (
          <li key={r.key} className="grid items-center gap-x-4 sm:grid-cols-[13rem_1fr_7rem]">
            <div className="min-w-0 pt-2 text-sm sm:py-2">
              <p className="flex justify-between gap-2"><span className="truncate font-medium">{r.label}</span><span className="shrink-0 tabular-nums sm:hidden">{span(r.low, r.high)}</span></p>
              <p className="truncate text-xs text-muted-foreground" title={r.detail}>{r.detail}</p>
            </div>
            <div className="relative h-8 sm:h-full sm:min-h-12" title={`${r.label}: ${span(r.low, r.high)}${r.typical !== null && r.low !== r.high ? `, typical ${lpaText(r.typical)}` : ""}`}>
              {ticks.map((t) => <i key={t} className="absolute inset-y-0 border-l border-border" style={{ left: at(t) }} />)}
              {r.low === r.high ? (
                <i className={cn("absolute top-1/2 z-10 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card", r.kind === "offer" ? OFFER : MARKET)} style={{ left: at(r.low) }} />
              ) : (
                <i className={cn("absolute top-1/2 h-3 -translate-y-1/2 rounded-sm", MARKET)} style={{ left: at(r.low), width: at(r.high - r.low) }} />
              )}
              {r.typical !== null && r.low !== r.high && <i className={cn("absolute top-1/2 z-10 h-5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-sm ring-2 ring-card", MARKET)} style={{ left: at(r.typical) }} />}
              {lines.map((l, i) => l.n !== null && <i key={i} className={cn("absolute inset-y-0 border-l-2", l.cls)} style={{ left: at(l.n) }} />)}
            </div>
            <span className="hidden text-right text-sm tabular-nums sm:block">{span(r.low, r.high)}</span>
          </li>
        ))}
        <li aria-hidden className="grid gap-x-4 sm:grid-cols-[13rem_1fr_7rem]">
          <span className="hidden sm:block" />
          <div className="relative h-5 text-[11px] text-muted-foreground tabular-nums">
            {ticks.map((t) => <span key={t} className={cn("absolute top-1", t > 0 && "-translate-x-1/2")} style={{ left: at(t) }}>{t}</span>)}
          </div>
          <span className="hidden pt-1 text-right text-[11px] text-muted-foreground sm:block">LPA</span>
        </li>
      </ul>
    </figure>
  );
}

// ---------------------------------------------------------------- negotiations

const OUTCOME_TONE: Record<Outcome, string> = {
  offer: "text-emerald-700 dark:text-emerald-400", accepted: "text-emerald-700 dark:text-emerald-400",
  talking: "text-amber-700 dark:text-amber-400", declined: "text-muted-foreground", closed: "text-muted-foreground",
};

/** "₹18 LPA (₹15 LPA fixed), ₹1 lakh joining bonus" */
function amounts(t: Talk) {
  const joining = t.joining ? `₹${t.joining} lakh joining bonus` : null;
  return [t.ctc === null ? null : `${lpaText(t.ctc)}${t.fixed === null ? "" : ` (${lpaText(t.fixed)} fixed)`}`, joining].filter(Boolean).join(", ");
}

function NegotiationCard({ n, onAdd, onEdit }: { n: Negotiation; onAdd: () => void; onEdit: (t: Talk) => void }) {
  const { app } = n;
  const posted = app.postedMax !== null ? `Posted ${span(app.postedMin ?? app.postedMax, app.postedMax)}` : null;
  const facts = [
    n.hike !== null && (n.hike === 0 ? "Same as you earn now" : `${hikeText(n.hike)} than now`),
    n.vsExpected !== null && (n.vsExpected === 0 ? "Exactly what you expect" : `${lpaText(Math.abs(n.vsExpected))} ${n.vsExpected > 0 ? "above" : "below"} what you expect`),
    n.gained !== null && n.gained !== 0 && `${n.gained > 0 ? "Up" : "Down"} ${lpaText(Math.abs(n.gained))} since the first offer`,
    posted,
  ].filter(Boolean);
  return (
    <li className="surface flex flex-col rounded-xl border border-border p-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold"><Link href={`/applications?open=${app.id}`} className="hover:underline">{app.company}</Link></h3>
          <p className="truncate text-muted-foreground">{app.title}</p>
        </div>
        <span className={cn("shrink-0 text-xs font-medium", OUTCOME_TONE[n.outcome])}>{OUTCOME_LABEL[n.outcome]}</span>
      </div>
      {facts.length > 0 && <p className="mt-2 text-muted-foreground">{facts.join(" · ")}</p>}
      <ol className="mt-3 flex-1 space-y-2.5 border-l border-border pl-4">
        {n.talks.map((t) => (
          <li key={t.id} className="relative">
            <span className={cn("absolute top-1.5 -left-[21px] size-2.5 rounded-full ring-4 ring-card", t.kind === "offered" || t.kind === "accepted" ? OFFER : "bg-muted-foreground")} />
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p>{talkLabel(t.kind)}{t.ctc !== null || t.joining ? <strong className="font-semibold tabular-nums"> {amounts(t)}</strong> : null}</p>
                {t.note && <p className="break-words whitespace-pre-wrap text-muted-foreground">{t.note}</p>}
                <p className="text-xs text-muted-foreground">{fmtDay(t.day)}</p>
              </div>
              <Button variant="ghost" size="icon" className="size-7 shrink-0 text-muted-foreground" aria-label={`Edit: ${talkLabel(t.kind)}, ${fmtDay(t.day)}`} onClick={() => onEdit(t)}><Pencil className="size-3.5" /></Button>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex items-center justify-between gap-2">
        <StatusBadge status={app.status} />
        <Button variant="outline" size="sm" onClick={onAdd}><Plus /> Add next step</Button>
      </div>
    </li>
  );
}

function BenchmarkRow({ b, d, onEdit }: { b: Benchmark; d: SalaryData; onEdit: () => void }) {
  const known = [b.low, b.typical, b.high].filter((x) => x !== null);
  const place = d.expected === null ? null : placeIn(b, d.expected);
  return (
    <li className="flex items-start gap-3 px-4 py-3 text-sm">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{[b.role, b.company].filter(Boolean).join(", ")}</p>
        <p className="text-xs text-muted-foreground">
          {[b.experience, b.location].filter(Boolean).map((x) => `${x} · `)}
          {b.sourceUrl ? <a href={b.sourceUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 underline-offset-2 hover:underline">{b.source} <ExternalLink className="size-3" /></a> : b.source}
          {" · "}{fmtDay(b.checkedOn)}
          {isStale(b, d.today) && <span className="text-amber-700 dark:text-amber-400"> · Over a year old, check it again</span>}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="font-medium tabular-nums">{span(Math.min(...known), Math.max(...known))}</p>
        {place && <p className="text-xs text-muted-foreground">Your expected CTC is {place === "within" ? (known.length === 1 ? "the same" : "within this") : place === "above" ? "higher" : "lower"}</p>}
      </div>
      <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" aria-label={`Edit benchmark ${b.role}`} onClick={onEdit}><Pencil className="size-3.5" /></Button>
    </li>
  );
}

// ---------------------------------------------------------------- forms

type Errors = Record<string, string[]>;

/** Runs a save, shows the result, and keeps the form open with its problems when it fails. */
function useSave(onDone: () => void) {
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Errors>({});
  const run = (call: () => Promise<ActionResult>, done: string) => start(async () => {
    const r = await safe(call());
    if (r.ok) { toast.success(done); onDone(); return; }
    setErrors(r.fieldErrors ?? {});
    toast.error(r.error);
  });
  return { pending, errors, run };
}

function Field({ id, label, errors, children }: { id: string; label: string; errors?: string[]; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      {children}
      {errors && <p className="text-xs text-destructive">{errors[0]}</p>}
    </div>
  );
}
const amountProps = { type: "number", inputMode: "decimal", step: "0.01", min: "0" } as const;

function FormFooter({ pending, label, onClose, onDelete }: { pending: boolean; label: string; onClose: () => void; onDelete?: () => void }) {
  return (
    <DialogFooter>
      {onDelete && <Button type="button" variant="ghost" className="text-destructive sm:mr-auto" disabled={pending} onClick={onDelete}><Trash2 /> Delete</Button>}
      <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
      <Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />}{label}</Button>
    </DialogFooter>
  );
}

function TalkDialog({ form, apps, today, onClose }: { form: TalkForm; apps: SalaryApp[]; today: string; onClose: () => void }) {
  const t = form.talk;
  const [appId, setAppId] = useState(form.appId);
  const [kind, setKind] = useState<TalkKind>(t?.kind ?? "offered");
  const [v, setV] = useState({
    day: t?.day ?? today, ctc: String(t?.ctc ?? ""), fixed: String(t?.fixed ?? ""), joining: String(t?.joining ?? ""), note: t?.note ?? "",
  });
  const [markOffer, setMarkOffer] = useState(!t);
  const { pending, errors, run } = useSave(onClose);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const app = apps.find((a) => a.id === appId);
  const money = kind === "asked" || kind === "offered" || kind === "accepted";
  const canMark = (kind === "offered" || kind === "accepted") && app !== undefined && app.status !== "offer";

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t ? "Edit step" : "Add offer or ask"}</DialogTitle>
          <DialogDescription>{app ? `${app.company}, ${app.title}` : "Which application is this about?"}</DialogDescription>
        </DialogHeader>
        {!app ? <AppPicker apps={apps} onPick={setAppId} /> : (
          <form className="space-y-3.5" onSubmit={(e) => {
            e.preventDefault();
            const amountsGiven = money ? { ctc: v.ctc, fixed: v.fixed, joining: kind === "asked" ? "" : v.joining } : {};
            run(() => saveTalkAction(t?.id ?? null, app.id, { kind, day: v.day, note: v.note, ...amountsGiven }, canMark && markOffer), t ? "Step saved" : "Step added");
          }}>
            <div className="grid grid-cols-2 gap-3">
              <Field id="st-kind" label="What happened">
                <NativeSelect id="st-kind" value={kind} onChange={(e) => setKind(e.target.value as TalkKind)}>
                  {TALK_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
                </NativeSelect>
              </Field>
              <Field id="st-day" label="Date" errors={errors.day}><Input id="st-day" type="date" max={today} value={v.day} onChange={set("day")} required /></Field>
            </div>
            {money && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field id="st-ctc" label={kind === "accepted" ? "Final CTC, if it changed" : "Total CTC (LPA)"} errors={errors.ctc}>
                  <Input id="st-ctc" {...amountProps} value={v.ctc} onChange={set("ctc")} required={kind !== "accepted"} autoFocus />
                </Field>
                <Field id="st-fixed" label="Of which fixed (LPA)" errors={errors.fixed}><Input id="st-fixed" {...amountProps} value={v.fixed} onChange={set("fixed")} /></Field>
                {kind !== "asked" && <Field id="st-join" label="Joining bonus (lakhs)" errors={errors.joining}><Input id="st-join" {...amountProps} value={v.joining} onChange={set("joining")} /></Field>}
              </div>
            )}
            <Field id="st-note" label={kind === "note" ? "Note" : "Note (optional)"} errors={errors.note}>
              <Textarea id="st-note" rows={3} maxLength={2000} value={v.note} onChange={set("note")} required={kind === "note"} placeholder="Who said it, what else was discussed, deadline to reply" />
            </Field>
            {canMark && (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={markOffer} onCheckedChange={(c) => setMarkOffer(c === true)} /> Move this application to Offer Received
              </label>
            )}
            <FormFooter pending={pending} label={t ? "Save" : "Add"} onClose={onClose}
              onDelete={t ? () => { if (confirm("Delete this step?")) run(() => deleteTalkAction(t.id), "Step deleted"); } : undefined} />
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Finds an application by company or role. Those with interviews or offers come first. */
function AppPicker({ apps, onPick }: { apps: SalaryApp[]; onPick: (id: string) => void }) {
  const [q, setQ] = useState("");
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const rank = (a: SalaryApp) => (a.status === "offer" ? 0 : a.status.startsWith("interview") ? 1 : a.status === "recruiter_contacted" ? 2 : 3);
    return apps.filter((a) => words.every((w) => `${a.company} ${a.title}`.toLowerCase().includes(w)))
      .sort((x, y) => rank(x) - rank(y)).slice(0, 8);
  }, [apps, q]);
  if (!apps.length) return <p className="text-sm text-muted-foreground">Add an application first, then record its pay here.</p>;
  return (
    <div className="space-y-2">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company or role" aria-label="Search your applications" autoFocus />
      <ul className="divide-y divide-border">
        {found.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => onPick(a.id)} className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-accent">
              <span className="min-w-0"><span className="block truncate font-medium">{a.company}</span><span className="block truncate text-xs text-muted-foreground">{a.title}</span></span>
              <StatusBadge status={a.status} />
            </button>
          </li>
        ))}
        {!found.length && <li className="px-2 py-3 text-sm text-muted-foreground">No application matches.</li>}
      </ul>
    </div>
  );
}

function BenchmarkDialog({ b, today, onClose }: { b: Benchmark | null; today: string; onClose: () => void }) {
  const [v, setV] = useState({
    role: b?.role ?? "", company: b?.company ?? "", location: b?.location ?? "", experience: b?.experience ?? "",
    low: String(b?.low ?? ""), typical: String(b?.typical ?? ""), high: String(b?.high ?? ""),
    source: b?.source ?? "", sourceUrl: b?.sourceUrl ?? "", checkedOn: b?.checkedOn ?? today,
  });
  const { pending, errors, run } = useSave(onClose);
  const input = (k: keyof typeof v, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <Field id={`sb-${k}`} label={label} errors={errors[k]}>
      <Input id={`sb-${k}`} value={v[k]} onChange={(e) => setV((s) => ({ ...s, [k]: e.target.value }))} {...props} />
    </Field>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{b ? "Edit benchmark" : "Add benchmark"}</DialogTitle>
          <DialogDescription>Fill in the amounts the source gives. One is enough.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3.5" onSubmit={(e) => { e.preventDefault(); run(() => saveBenchmarkAction(b?.id ?? null, v), b ? "Benchmark saved" : "Benchmark added"); }}>
          <div className="grid grid-cols-2 gap-3">
            {input("role", "Role", { required: true, maxLength: 120, placeholder: "Software Engineer II" })}
            {input("company", "Company (optional)", { maxLength: 120 })}
            {input("experience", "Experience (optional)", { maxLength: 40, placeholder: "3–5 years" })}
            {input("location", "Location (optional)", { maxLength: 120 })}
          </div>
          <div className="grid grid-cols-3 gap-3">
            {input("low", "Low (LPA)", amountProps)}
            {input("typical", "Typical (LPA)", amountProps)}
            {input("high", "High (LPA)", amountProps)}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {input("source", "Source", { required: true, maxLength: 120, placeholder: "AmbitionBox" })}
            {input("checkedOn", "Checked on", { type: "date", max: today, required: true })}
          </div>
          {input("sourceUrl", "Link (optional)", { type: "url", maxLength: 2000, placeholder: "https://" })}
          <FormFooter pending={pending} label={b ? "Save" : "Add"} onClose={onClose}
            onDelete={b ? () => { if (confirm("Delete this benchmark?")) run(() => deleteBenchmarkAction(b.id), "Benchmark deleted"); } : undefined} />
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Edits the two profile fields every application form asks for. */
function NumbersDialog({ d, onClose }: { d: SalaryData; onClose: () => void }) {
  const [current, setCurrent] = useState(String(d.current ?? ""));
  const [expected, setExpected] = useState(String(d.expected ?? ""));
  const { pending, errors, run } = useSave(onClose);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Current and expected CTC</DialogTitle>
          <DialogDescription>Also updates your profile, which application forms are filled from.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3.5" onSubmit={(e) => { e.preventDefault(); run(() => saveCandidateProfile({ currentCtcLpa: current, expectedCtcLpa: expected }), "Saved"); }}>
          <div className="grid grid-cols-2 gap-3">
            <Field id="sn-current" label="Current (LPA)" errors={errors.currentCtcLpa}><Input id="sn-current" {...amountProps} value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
            <Field id="sn-expected" label="Expected (LPA)" errors={errors.expectedCtcLpa}><Input id="sn-expected" {...amountProps} value={expected} onChange={(e) => setExpected(e.target.value)} /></Field>
          </div>
          <FormFooter pending={pending} label="Save" onClose={onClose} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
