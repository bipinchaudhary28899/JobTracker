// Copied from the web app's src/lib/referral-types.ts so the app words referral messages exactly the same.
// Keep the two in sync.
// Referrals per job: statuses, the messages to send, and the timing rules. Client-safe, shared by
// the website, the API (for the Android app) and the AI connector, so every place words the asks
// the same way.

export type ReferralStatus = "asked" | "referred" | "declined" | "no_reply" | "thanked";
export type ReferralChannel = "linkedin" | "whatsapp" | "email" | "other";

export const REFERRAL_STATUS: Record<ReferralStatus, { label: string; color: string }> = {
  asked: { label: "Asked", color: "#8CC4FF" },
  referred: { label: "Referred", color: "#2BFF88" },
  declined: { label: "Declined", color: "#FF6B6B" },
  no_reply: { label: "No reply", color: "#8b8b93" },
  thanked: { label: "Thanked", color: "#C792EA" },
};

/** Timing: when an ask counts as slow, and when to stop waiting and apply directly. */
export const REFERRAL_RULES = {
  /** No answer after this many days: nudge them, or ask someone else. */
  slowAfterDays: 3,
  /** Not applied yet and no referral after this many days: apply directly (a late referral is no use). */
  applyAnywayAfterDays: 5,
  /** Ask at least this many people per job so one slow reply doesn't hold it up. */
  minReferees: 2,
};

export type Referee = {
  referralId: string;
  contactId: string;
  name: string;
  firstName: string;
  contactCompany: string | null;
  linkedinUrl: string | null;
  email: string | null;
  phone: string | null;
  status: ReferralStatus;
  channel: ReferralChannel;
  appliedWhenAsked: boolean;
  referralLink: string | null;
  askedOn: string;
  respondedOn: string | null;
  thankedOn: string | null;
  notes: string | null;
};

export type ReferralJob = {
  /** application id, or "company|job" for a job not applied to yet. */
  key: string;
  company: string;
  role: string | null;
  jobRef: string | null;
  applicationId: string | null;
  applicationStatus: string | null;
  /** Applied (or further along) already. */
  applied: boolean;
  referees: Referee[];
  /** Who referred (first one), if anyone. */
  referredBy: Referee | null;
  /** What needs doing for this job now, most important first. */
  todo: ReferralTodo[];
};

export type ReferralTodo =
  | { kind: "apply_via_link"; text: string; referralId: string }
  | { kind: "thank"; text: string; referralIds: string[] }
  | { kind: "apply_anyway"; text: string }
  | { kind: "nudge"; text: string; referralIds: string[] }
  | { kind: "ask_more"; text: string };

/** A target company/application with people you could ask but haven't. */
export type ReferralOpportunity = {
  applicationId: string;
  company: string;
  role: string;
  status: string;
  jobUrl: string | null;
  people: { contactId: string; name: string; role: string | null; warm: boolean }[];
};

export type MessageMe = { name: string; intro: string; pitch: string };

export const firstNameOf = (name: string) => {
  const f = name.trim().split(/\s+/)[0] ?? "";
  return f ? f[0].toUpperCase() + f.slice(1).toLowerCase() : "";
};

const isLink = (s: string | null | undefined) => !!s && /^https?:\/\//i.test(s.trim());

/** "the SDE II role at Microsoft (Job ID: 200069046)"; a job link goes on its own line instead (see linkLine). */
const jobLine = (role: string | null, company: string, jobRef: string | null) => {
  const r = role?.trim() ? `the ${role.trim()} role` : "a role";
  const ref = jobRef?.trim() && !isLink(jobRef) ? ` (Job ID: ${jobRef.trim()})` : "";
  return `${r} at ${company}${ref}`;
};
const linkLine = (jobRef: string | null) => (isLink(jobRef) ? `\n\nJob link: ${jobRef!.trim()}` : "");

/**
 * The ask. Two short paragraphs after "Hi <first name>,": who you are, then the job and the ask.
 * It reads differently when you've already applied ("I have already applied… could you refer me
 * for this application?") from when you haven't ("here is the job id… would you refer me?").
 */
export function askMessage(o: { to: string; me: MessageMe; company: string; role: string | null; jobRef: string | null; applied: boolean }) {
  const hi = `Hi ${firstNameOf(o.to)},`;
  const p1 = o.me.intro.trim();
  const job = jobLine(o.role, o.company, o.jobRef);
  const p2 = o.applied
    ? `I have already applied for ${job}. Is it possible for you to refer me for this job? ${o.me.pitch.trim()}`
    : `I'm interested in ${job} and haven't applied yet, so I'd love to apply through your referral. ${o.me.pitch.trim()} Could you please refer me for it?`;
  return `${hi}\n\n${p1}\n\n${p2}${linkLine(o.jobRef)}\n\nThanks,\n${firstNameOf(o.me.name) || o.me.name}`;
}

/** The thank-you for people asked for a job that someone else has now referred you for. */
export function thankMessage(o: { to: string; me: MessageMe; company: string; role: string | null }) {
  const role = o.role?.trim() ? `the ${o.role.trim()} role` : "the role";
  return `Hi ${firstNameOf(o.to)},\n\nThank you so much for your help with ${role} at ${o.company}. I've now received a referral for it, so there's no need to refer me for this one.\n\nI really appreciate your time, and I'd be glad to return the favour anytime.\n\nThanks,\n${firstNameOf(o.me.name) || o.me.name}`;
}

/** A friendly follow-up when an ask has gone quiet. */
export function nudgeMessage(o: { to: string; me: MessageMe; company: string; role: string | null; jobRef: string | null; applied: boolean }) {
  return `Hi ${firstNameOf(o.to)},\n\nJust following up on my earlier message about ${jobLine(o.role, o.company, o.jobRef)}${o.applied ? ", which I've already applied for" : ""}. I'd be really grateful for a referral if you're able to.\n\nThanks,\n${firstNameOf(o.me.name) || o.me.name}`;
}

/** A message to post in a group (e.g. an alumni WhatsApp group) with the "Refer me" link. */
export function groupMessage(o: { me: MessageMe; url: string; companies: string[] }) {
  const list = o.companies.slice(0, 10).join(", ");
  const more = o.companies.length > 10 ? ` and ${o.companies.length - 10} more product companies` : "";
  return `Hi everyone,\n\n${o.me.intro.trim()}\n\nI'm looking for referrals${list ? ` at ${list}${more}` : ""}. If you work at any product company and can refer, please tap the link, pick your company (or type it) and leave your name; I'll send you my resume and the job ID right away:\n${o.url}\n\nThank you!`;
}

/**
 * A LinkedIn post asking for referrals: who you are, what you're after, and the "Refer me" link
 * where anyone who can refer adds their details (you then reach out with the job ID).
 * LinkedIn shows the link's banner as the preview.
 */
export function linkedinPost(o: { me: MessageMe; url: string; companies: string[] }) {
  const list = o.companies.slice(0, 8).join(", ");
  const more = o.companies.length > 8 ? ` and ${o.companies.length - 8} more` : "";
  return [
    "I'm looking for referrals 🤝",
    "",
    o.me.intro.trim(),
    "",
    `I'm exploring my next role at product companies${list ? `: ${list}${more}` : ""}.`,
    "",
    "If you work at one of these (or any product company) and can refer, I'd be really grateful. Please add your details at the link below; it takes 30 seconds, and I'll reach out with the exact job ID and my resume.",
    "",
    `👉 ${o.url}`,
    "",
    "A like or repost helps this reach the right people. Thank you! 🙏",
    "",
    "#referral #hiring #softwareengineer #fullstackdeveloper #opentowork",
  ].join("\n");
}
