// Applications list filters and sorting, shared by the applications page and
// the CSV export so "export current view" matches what is on screen. Client-safe.

export type AppSort = "applied_desc" | "applied_asc" | "company" | "followup" | "updated";

export const SORTS: { key: AppSort; label: string }[] = [
  { key: "applied_desc", label: "Newest applied" },
  { key: "applied_asc", label: "Oldest applied" },
  { key: "company", label: "Company A–Z" },
  { key: "followup", label: "Next follow-up" },
  { key: "updated", label: "Recently updated" },
];

export type AppFilters = {
  q?: string;
  status?: string;
  portal?: string;
  mode?: string;
  level?: string;
  from?: string;
  to?: string;
  sort?: AppSort;
};

export const FILTER_KEYS = ["q", "status", "portal", "mode", "level", "from", "to", "sort"] as const;

type Filterable = {
  company: string; title: string; techStack: string[]; status: string; portalId: string | null;
  workMode: string | null; jobLevel: string | null; dateApplied: string | null; nextFollowUp: string | null;
  updatedAt: Date | string;
};

export function filterApps<T extends Filterable>(apps: T[], f: AppFilters): T[] {
  const needle = (f.q ?? "").trim().toLowerCase();
  const out = apps.filter(
    (a) =>
      (!needle || a.company.toLowerCase().includes(needle) || a.title.toLowerCase().includes(needle) ||
        a.techStack.some((t) => t.toLowerCase().includes(needle))) &&
      (!f.status || a.status === f.status) &&
      (!f.portal || a.portalId === f.portal) &&
      (!f.mode || a.workMode === f.mode) &&
      (!f.level || a.jobLevel === f.level) &&
      (!f.from || (a.dateApplied ?? "") >= f.from) &&
      (!f.to || (a.dateApplied ?? "9999") <= f.to),
  );
  const cmp: Record<AppSort, (x: T, y: T) => number> = {
    applied_desc: (x, y) => (y.dateApplied ?? "").localeCompare(x.dateApplied ?? ""),
    applied_asc: (x, y) => (x.dateApplied ?? "9999").localeCompare(y.dateApplied ?? "9999"),
    company: (x, y) => x.company.localeCompare(y.company),
    followup: (x, y) => (x.nextFollowUp ?? "9999").localeCompare(y.nextFollowUp ?? "9999"),
    updated: (x, y) => new Date(y.updatedAt).getTime() - new Date(x.updatedAt).getTime(),
  };
  return [...out].sort(cmp[f.sort ?? "applied_desc"] ?? cmp.applied_desc);
}

/** Reads filters from URL search params (unknown values are ignored). */
export function filtersFromParams(sp: URLSearchParams): AppFilters {
  const f: AppFilters = {};
  for (const k of FILTER_KEYS) {
    const v = sp.get(k)?.trim();
    if (v) (f as Record<string, string>)[k] = v.slice(0, 200);
  }
  if (f.sort && !SORTS.some((s) => s.key === f.sort)) delete f.sort;
  return f;
}

export function filtersToParams(f: AppFilters) {
  const sp = new URLSearchParams();
  for (const k of FILTER_KEYS) if (f[k]) sp.set(k, String(f[k]));
  return sp;
}
