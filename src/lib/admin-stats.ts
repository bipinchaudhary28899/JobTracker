// How people's job searches are going, worked out from the counts the admin panel gets. Client-safe and pure.

/** One account. The numbers are null until the person agrees to the notice that says admins see them. */
export type Person = {
  id: string; name: string; email: string; role: string; plan: string;
  /** Dates as shown, and as numbers to sort by. */
  joined: string; joinedAt: number; lastSeen: string | null;
  /** Everything they track, saved jobs included. Known for every account. */
  tracked: number;
  numbers: Numbers | null;
};
export type Numbers = {
  sent: number; sent30: number; callbacks: number; interviews: number; offers: number; rejected: number; inProgress: number;
  activeDays: number; activeDays30: number; streak: number; longest: number;
  /** Days since they last logged anything; null when they never did. */
  idleDays: number | null;
};

export const SEGMENTS = {
  active: { label: "Active", hint: "Logged something in the last 7 days" },
  slowing: { label: "Slowing down", hint: "Last logged something 8 to 30 days ago" },
  quiet: { label: "Quiet", hint: "Nothing logged for over 30 days" },
  empty: { label: "Not started", hint: "Has an account, but nothing logged yet" },
  waiting: { label: "Not agreed yet", hint: "Hasn't agreed to the current privacy notice, so their numbers aren't counted" },
} as const;
export type Segment = keyof typeof SEGMENTS;

export function segmentOf(p: Pick<Person, "numbers">): Segment {
  const n = p.numbers;
  if (!n) return "waiting";
  if (n.idleDays === null) return n.sent ? "quiet" : "empty";
  return n.idleDays <= 7 ? "active" : n.idleDays <= 30 ? "slowing" : "quiet";
}

/** A percentage of what was sent, or null when nothing was. */
export const share = (part: number, whole: number) => (whole ? (part / whole) * 100 : null);
export const pct = (part: number, whole: number) => {
  const v = share(part, whole);
  return v === null ? "—" : `${v > 0 && v < 10 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v)}%`;
};

export function totals(people: Person[]) {
  const t = { counted: 0, sent: 0, callbacks: 0, interviews: 0, offers: 0, withOffer: 0 };
  for (const { numbers: n } of people) {
    if (!n) continue;
    t.counted++;
    t.sent += n.sent;
    t.callbacks += n.callbacks;
    t.interviews += n.interviews;
    t.offers += n.offers;
    if (n.offers) t.withOffer++;
  }
  return t;
}

/** Sent this many without one callback: worth a look. Fewer says little, as callbacks are rare. */
export const MANY_SENT = 30;
const DAY = 86_400_000;

/** Why someone could use a hand, or null. People with an offer are done, not stuck. */
export function needsHelp(p: Person, now: number): string | null {
  const n = p.numbers;
  if (!n || n.offers) return null;
  const segment = segmentOf(p);
  if (segment === "empty") {
    const days = Math.floor((now - p.joinedAt) / DAY);
    return days >= 3 ? `Joined ${days} days ago and hasn't logged anything` : null;
  }
  if (n.sent >= MANY_SENT && !n.callbacks) return `${n.sent} applications sent, no callback yet`;
  if (segment !== "active" && n.idleDays !== null) return `Nothing logged for ${n.idleDays} days`;
  return null;
}

/** The furthest along first: offers, then interviews, then callbacks, then the better rate. */
export function furthest(people: Person[]) {
  return people
    .filter((p) => p.numbers && p.numbers.callbacks > 0)
    .sort((a, b) => {
      const x = a.numbers!, y = b.numbers!;
      return y.offers - x.offers || y.interviews - x.interviews || y.callbacks - x.callbacks || y.callbacks / y.sent - x.callbacks / x.sent;
    });
}
