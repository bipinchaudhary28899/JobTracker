// Contacts and referrals: labels and the shape the screens use. Client-safe.

export const CONTACT_RELATIONS = [
  { key: "referrer", label: "Referrer" },
  { key: "recruiter", label: "Recruiter" },
  { key: "hiring_manager", label: "Hiring manager" },
  { key: "peer", label: "Peer / friend" },
  { key: "other", label: "Other" },
] as const;

export const REFERRAL_STATUSES = [
  { key: "none", label: "No referral", color: "#8b8b93" },
  { key: "to_ask", label: "To ask", color: "#FFD166" },
  { key: "asked", label: "Asked", color: "#8CC4FF" },
  { key: "referred", label: "Referred", color: "#2BFF88" },
  { key: "declined", label: "Declined", color: "#FF6B6B" },
] as const;

export type ContactRelation = (typeof CONTACT_RELATIONS)[number]["key"];
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number]["key"];

export const relationLabel = (k: string) => CONTACT_RELATIONS.find((r) => r.key === k)?.label ?? k;
export const referralMeta = (k: string) => REFERRAL_STATUSES.find((r) => r.key === k) ?? REFERRAL_STATUSES[0];

export type Contact = {
  id: string;
  name: string;
  company: string | null;
  role: string | null;
  relation: ContactRelation;
  email: string | null;
  phone: string | null;
  linkedinUrl: string | null;
  referralStatus: ReferralStatus;
  /** YYYY-MM-DD */
  askedOn: string | null;
  lastContacted: string | null;
  nextFollowUp: string | null;
  applicationId: string | null;
  applicationCompany: string | null;
  applicationTitle: string | null;
  notes: string | null;
  updatedAt: string;
};
