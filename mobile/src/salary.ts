// Copied from the web app's src/lib/salary.ts so the app counts and words everything the same way.
// Keep the two in sync (test/salary.test.ts checks).
// Salary (migration 025): what the student earns and wants, what companies post, ask and offer, and
// what the market pays. Client-safe and pure: the page, the MCP tools and the tests share it.
// Every figure is LPA (lakhs a year).

export const TALK_KINDS = [
  { key: "asked", label: "I asked for" },
  { key: "offered", label: "They offered" },
  { key: "accepted", label: "I accepted" },
  { key: "declined", label: "I declined" },
  { key: "note", label: "Note" },
] as const;
export type TalkKind = (typeof TALK_KINDS)[number]["key"];
export const TALK_KEYS = TALK_KINDS.map((k) => k.key) as [TalkKind, ...TalkKind[]];
export const talkLabel = (k: TalkKind) => TALK_KINDS.find((x) => x.key === k)!.label;

/** One step of a negotiation. */
export type Talk = {
  id: string; applicationId: string; kind: TalkKind; day: string;
  ctc: number | null; fixed: number | null; joining: number | null; note: string | null;
};
export type SalaryApp = {
  id: string; company: string; title: string; status: string; postedMin: number | null; postedMax: number | null;
};
export type Benchmark = {
  id: string; role: string; company: string | null; location: string | null; experience: string | null;
  low: number | null; typical: number | null; high: number | null; source: string; sourceUrl: string | null; checkedOn: string;
};
export type SalaryData = {
  today: string; current: number | null; expected: number | null;
  /** Oldest first; within a day, in the order they were added. */
  talks: Talk[]; apps: SalaryApp[]; benchmarks: Benchmark[];
};

const round = (n: number, places = 1) => Number(n.toFixed(places));
/** "₹18 LPA", "₹12.5 LPA". */
export const lpaText = (n: number) => `₹${round(n, 2)} LPA`;
/** How much more (or less) `to` is than `from`, in whole percent. */
export const hike = (from: number | null, to: number | null) => (from && to ? Math.round(((to - from) / from) * 100) : null);
/** "80% more", "5% less", "the same". */
export const hikeText = (pct: number) => (pct === 0 ? "the same" : `${Math.abs(pct)}% ${pct > 0 ? "more" : "less"}`);

/** The value a share `q` of the sorted list lies below, between neighbours when it falls between two. */
export function quantile(sorted: number[], q: number) {
  const at = (sorted.length - 1) * q, i = Math.floor(at);
  return sorted[i] + (sorted[Math.min(i + 1, sorted.length - 1)] - sorted[i]) * (at - i);
}

// Outside this a posted figure is a typing mistake (rupees or thousands instead of lakhs), not pay.
const PLAUSIBLE = { min: 1, max: 300 };
/** Fewer postings than this say nothing about the market. */
export const MIN_POSTED = 5;

export type Posted = { count: number; low: number; typical: number; high: number; reachExpected: number | null };

/** The most that the student's own tracked jobs say they pay. Null when too few postings give a figure. */
export function postedPay(apps: SalaryApp[], expected: number | null): Posted | null {
  const tops = apps.flatMap((a) => (a.postedMax !== null && a.postedMax >= PLAUSIBLE.min && a.postedMax <= PLAUSIBLE.max ? [a.postedMax] : []))
    .sort((x, y) => x - y);
  if (tops.length < MIN_POSTED) return null;
  return {
    count: tops.length, low: round(quantile(tops, 0.25)), typical: round(quantile(tops, 0.5)), high: round(quantile(tops, 0.75)),
    reachExpected: expected === null ? null : tops.filter((t) => t >= expected).length,
  };
}

export type Outcome = "accepted" | "declined" | "closed" | "offer" | "talking";
export const OUTCOME_LABEL: Record<Outcome, string> = {
  accepted: "Accepted", declined: "Declined", closed: "Closed", offer: "Offer on the table", talking: "Talking",
};
export type Negotiation = {
  app: SalaryApp; talks: Talk[]; outcome: Outcome;
  asked: number | null; offer: Talk | null;
  /** First offer to latest offer. Null until there are two. */
  gained: number | null;
  /** Latest offer against current CTC, in percent. */
  hike: number | null;
  /** Latest offer minus expected CTC. */
  vsExpected: number | null;
};

const CLOSED = ["rejected", "withdrawn", "no_response"];

/** One entry per application with pay talks, open ones first, then the most recent. */
export function negotiations(d: SalaryData): Negotiation[] {
  const byApp = new Map<string, Talk[]>();
  for (const t of d.talks) byApp.set(t.applicationId, [...(byApp.get(t.applicationId) ?? []), t]);
  const open = (n: Negotiation) => (n.outcome === "offer" || n.outcome === "talking" ? 0 : 1);
  return d.apps.flatMap((app): Negotiation[] => {
    const talks = byApp.get(app.id);
    if (!talks) return [];
    const offers = talks.filter((t) => t.kind === "offered");
    const decision = talks.filter((t) => t.kind !== "note").at(-1)?.kind;
    // Accepting may carry the final figure, when it differs from the last offer.
    const offer = talks.filter((t) => t.kind === "offered" || (t.kind === "accepted" && t.ctc !== null)).at(-1) ?? null;
    return [{
      app, talks, offer,
      outcome: decision === "accepted" || decision === "declined" ? decision : CLOSED.includes(app.status) ? "closed" : offer ? "offer" : "talking",
      asked: talks.filter((t) => t.kind === "asked").at(-1)?.ctc ?? null,
      gained: offers.length && offer !== offers[0] ? round(offer!.ctc! - offers[0].ctc!, 2) : null,
      hike: hike(d.current, offer?.ctc ?? null),
      vsExpected: offer && d.expected !== null ? round(offer.ctc! - d.expected, 2) : null,
    }];
  }).sort((x, y) => open(x) - open(y) || y.talks.at(-1)!.day.localeCompare(x.talks.at(-1)!.day));
}

export type Place = "below" | "within" | "above";
/** Where an amount falls in a benchmark. With one figure only, "within" means equal to it. */
export function placeIn(b: Pick<Benchmark, "low" | "typical" | "high">, amount: number): Place {
  const known = [b.low, b.typical, b.high].filter((x) => x !== null);
  return amount < Math.min(...known) ? "below" : amount > Math.max(...known) ? "above" : "within";
}

const STALE_DAYS = 365;
export const isStale = (b: Benchmark, today: string) => (Date.parse(today) - Date.parse(b.checkedOn)) / 86400_000 > STALE_DAYS;

/** The highest offer that is still open or was accepted. */
export function bestOffer(ns: Negotiation[]) {
  const live = ns.filter((n) => n.offer && (n.outcome === "offer" || n.outcome === "accepted"));
  return live.sort((x, y) => y.offer!.ctc! - x.offer!.ctc!)[0] ?? null;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** What the numbers say, in sentences. Only states what the records show. */
export function salaryFindings(d: SalaryData): string[] {
  const out: string[] = [];
  const ns = negotiations(d), posted = postedPay(d.apps, d.expected), best = bestOffer(ns);
  if (posted && d.expected !== null) {
    const n = posted.reachExpected!;
    out.push(`${n} of the ${posted.count} jobs you track that show their pay can go up to ${lpaText(d.expected)} or more (${Math.round((n / posted.count) * 100)}%).`);
  }
  if (d.expected !== null) {
    const fresh = d.benchmarks.filter((b) => !isStale(b, d.today));
    const places = fresh.map((b) => placeIn(b, d.expected!));
    const count = (p: Place) => places.filter((x) => x === p).length;
    if (fresh.length === 1)
      out.push(`Your expected CTC is ${places[0]} your one benchmark from the last year.`);
    else if (fresh.length) {
      const parts = [["below", count("below")], ["within", count("within")], ["above", count("above")]] as const;
      out.push(`Your expected CTC is ${parts.filter(([, n]) => n).map(([p, n]) => `${p} ${n}`).join(", ")} of your ${fresh.length} benchmarks from the last year.`);
    }
  }
  if (best && d.expected !== null) {
    const gap = best.vsExpected!;
    out.push(`Your best offer, ${lpaText(best.offer!.ctc!)} from ${best.app.company}, is ${gap === 0 ? "exactly what you expect" : `${lpaText(Math.abs(gap))} ${gap > 0 ? "above" : "below"} what you expect`}.`);
  }
  const asks = ns.flatMap((n) => (n.asked !== null ? [n.asked] : []));
  if (asks.length > 1 && Math.min(...asks) !== Math.max(...asks))
    out.push(`You have asked for different amounts: ${lpaText(Math.min(...asks))} to ${lpaText(Math.max(...asks))} across ${asks.length} companies.`);
  const raised = ns.filter((n) => n.gained !== null);
  if (raised.length) {
    const up = raised.filter((n) => n.gained! > 0);
    out.push(up.length
      ? `Negotiating raised ${up.length} of ${plural(raised.length, "offer")}, by ${lpaText(up.reduce((s, n) => s + n.gained!, 0) / up.length)} on average.`
      : `Negotiating hasn't raised an offer yet (${plural(raised.length, "try").replace("trys", "tries")}).`);
  }
  return out;
}

/** Rows for the comparison chart, on one shared scale. */
export type RangeRow = { key: string; label: string; detail: string; kind: "posted" | "benchmark" | "offer"; low: number; typical: number | null; high: number };
export function rangeRows(d: SalaryData): RangeRow[] {
  const posted = postedPay(d.apps, d.expected);
  const rows: RangeRow[] = [];
  for (const n of negotiations(d))
    if (n.offer && (n.outcome === "offer" || n.outcome === "accepted"))
      rows.push({ key: `o-${n.app.id}`, label: n.app.company, detail: OUTCOME_LABEL[n.outcome], kind: "offer", low: n.offer.ctc!, typical: n.offer.ctc, high: n.offer.ctc! });
  if (posted)
    rows.push({ key: "posted", label: "Jobs you track", detail: `Middle half of ${posted.count} posted maximums`, kind: "posted", low: posted.low, typical: posted.typical, high: posted.high });
  for (const b of d.benchmarks) {
    const known = [b.low, b.typical, b.high].filter((x) => x !== null);
    rows.push({
      key: b.id, label: [b.role, b.company].filter(Boolean).join(", "), detail: [b.experience, b.location, b.source].filter(Boolean).join(" · "),
      kind: "benchmark", low: Math.min(...known), typical: b.typical, high: Math.max(...known),
    });
  }
  return rows;
}
