// Application experiments: what the form on the phone needs. A copy of the same parts of src/lib/experiments.ts
// in the web app (test/experiments.test.ts checks they stay the same); the server works out every result.

export const MAX_GROUPS = 4;
export const MIN_GROUP = 10;

export const TEMPLATES: { title: string; name: string; groups: { label: string; details: string }[] }[] = [
  {
    title: "Resume and referral", name: "Existing resume, matched resume or referral",
    groups: [
      { label: "Existing resume", details: "Send the usual resume as it is." },
      { label: "Matched resume", details: "Match the resume to the job description first." },
      { label: "Referral", details: "Apply through someone who works there." },
    ],
  },
  {
    title: "Resume only", name: "Existing resume or matched resume",
    groups: [
      { label: "Existing resume", details: "Send the usual resume as it is." },
      { label: "Matched resume", details: "Match the resume to the job description first." },
    ],
  },
  {
    title: "Speed", name: "New jobs or older ones",
    groups: [
      { label: "Posted in the last day", details: "Apply the day the job goes up or the day after." },
      { label: "Posted 3 or more days ago", details: "Apply to jobs that have been open a while." },
    ],
  },
  { title: "My own", name: "", groups: [{ label: "", details: "" }, { label: "", details: "" }] },
];

function smallestVisible(usual: number, perGroup: number): number {
  const a = Math.asin(Math.sqrt(Math.min(1, Math.max(0, usual / 100)))) + Math.sqrt(15.7 / perGroup) / 2;
  return a >= Math.PI / 2 ? 100 : Math.sin(a) ** 2 * 100;
}

/** What a target can and can't show. */
export function targetAdvice(usual: number | null, perGroup: number): string {
  if (!Number.isFinite(perGroup) || perGroup < MIN_GROUP) return `Use at least ${MIN_GROUP} in each group.`;
  const from = usual === null || usual <= 0 ? 3 : usual;
  const to = Math.ceil(smallestVisible(from, perGroup));
  return `With ${perGroup} in each group, a real improvement shows up reliably only if it lifts callbacks from ${from.toFixed(1).replace(/\.0$/, "")}% to about ${to}% or more. Smaller gains need more applications.`;
}
