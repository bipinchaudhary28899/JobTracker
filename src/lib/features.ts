// Features that can be put behind the premium plan from the admin page. The admin picks which ones
// are premium; nothing is gated until the admin also turns payments on. Adding a feature here only
// lists it on the admin page: also call featureAccess() where the feature runs (see src/lib/billing.ts).
//
// Never list data export, account deletion or anything else a student needs to use their DPDP rights.

export const PREMIUM_CANDIDATES = [
  {
    key: "ai_connections",
    label: "AI connections",
    description: "Connect Claude and other AI agents to read and log applications.",
  },
  {
    key: "analytics",
    label: "Analytics",
    description: "Charts, funnels and response rates on the Analytics page.",
  },
  {
    key: "achievements",
    label: "Achievements",
    description: "Badges that level up with applications sent, interviews, offers, streaks and more.",
  },
  {
    key: "csv_import",
    label: "CSV import",
    description: "Bring in applications in bulk from a spreadsheet.",
  },
] as const;

export type FeatureKey = (typeof PREMIUM_CANDIDATES)[number]["key"];
export const FEATURE_KEYS = PREMIUM_CANDIDATES.map((f) => f.key) as FeatureKey[];
export const isFeatureKey = (k: string): k is FeatureKey => (FEATURE_KEYS as string[]).includes(k);
export const featureInfo = (k: FeatureKey) => PREMIUM_CANDIDATES.find((f) => f.key === k)!;

export type Plan = "free" | "premium";
export const PLAN_LABEL: Record<Plan, string> = { free: "Free", premium: "Premium" };

/** What a page needs to show a locked feature. */
export type FeatureAccess = { allowed: boolean; premium: boolean; plan: Plan; requested: boolean };
