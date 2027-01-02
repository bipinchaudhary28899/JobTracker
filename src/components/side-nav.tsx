"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useSyncExternalStore } from "react";
import { ChevronDown } from "lucide-react";
import { BrandIcon, type BrandIconName } from "@/components/brand-icons";
import { cn } from "@/lib/utils";

type Item = { href: string; label: string; icon: BrandIconName };
type Group = { key: string; label: string; items: Item[] };

const TOP: Item[] = [
  { href: "/", label: "Dashboard", icon: "dashboard" },
  { href: "/tasks", label: "Daily Tasks", icon: "streak" },
];

const GROUPS: Group[] = [
  { key: "search", label: "Job search", items: [
    { href: "/applications", label: "Applications", icon: "applied" },
    { href: "/interviews", label: "Interviews", icon: "interview" },
    { href: "/openings", label: "Job Finder", icon: "search" },
    { href: "/portals", label: "Career Portals", icon: "company" },
  ] },
  { key: "people", label: "People", items: [
    { href: "/referrals", label: "Referrals", icon: "target" },
    { href: "/contacts", label: "Contacts", icon: "profile" },
  ] },
  { key: "progress", label: "Progress", items: [
    { href: "/analytics", label: "Analytics", icon: "stats" },
    { href: "/activity", label: "Activity Log", icon: "activity" },
    { href: "/calendar", label: "Calendar", icon: "calendar" },
    { href: "/achievements", label: "Achievements", icon: "trophy" },
    { href: "/linkedin", label: "LinkedIn Analysis", icon: "notes" },
  ] },
  { key: "money", label: "Resume & salary", items: [
    { href: "/resumes", label: "Resumes", icon: "resume" },
    { href: "/salary", label: "Salary", icon: "salary" },
  ] },
];

// Profile is in the menu under the name and photo (UserMenu in app-shell.tsx), not here.
const BOTTOM: Item[] = [
  { href: "/settings", label: "Settings", icon: "settings" },
];

// Shown only to admins (users.role = 'admin'); the panel has its own sign-in (/admin/login).
const ADMIN: Item = { href: "/admin", label: "Admin", icon: "target" };

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

// Which sections this person opened or closed, kept on this device and shared by the sidebar and the phone panel.
const KEY = "jt_nav_open";
const CHANGED = "jt-nav-open";
let memory = "{}"; // used when storage is blocked
const read = () => { try { return localStorage.getItem(KEY) ?? memory; } catch { return memory; } };
const subscribe = (cb: () => void) => {
  window.addEventListener(CHANGED, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(CHANGED, cb); window.removeEventListener("storage", cb); };
};
function parse(raw: string): Record<string, unknown> {
  try { const v = JSON.parse(raw); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
function save(key: string, open: boolean) {
  memory = JSON.stringify({ ...parse(read()), [key]: open });
  try { localStorage.setItem(KEY, memory); } catch {}
  window.dispatchEvent(new Event(CHANGED));
}

function NavLink({ item, active, onNavigate }: { item: Item; active: boolean; onNavigate?: () => void }) {
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-md px-2.5 py-2 text-sm transition-colors",
        active ? "bg-sidebar-accent text-foreground shadow-layer" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
      )}
    >
      <BrandIcon name={item.icon} className={cn("size-[18px]", active && "text-foreground")} dot={active ? "var(--signal)" : false} />
      <span className="flex-1">{item.label}</span>
    </Link>
  );
}

/** The menu: everyday pages on top, the rest in sections that open and close. `wrap` is the year while the year wrap is on (src/lib/wrap.ts). */
export function SideNav({ onNavigate, admin = false, wrap = null }: { onNavigate?: () => void; admin?: boolean; wrap?: number | null }) {
  const pathname = usePathname();
  const id = useId();
  const saved = parse(useSyncExternalStore(subscribe, read, () => "{}"));
  const link = (item: Item) => <NavLink key={item.href} item={item} active={isActive(pathname, item.href)} onNavigate={onNavigate} />;
  const top: Item[] = wrap ? [{ href: "/wrap", label: `${wrap} Wrap`, icon: "trophy" }, ...TOP] : TOP;
  return (
    <nav className="flex flex-col gap-0.5">
      {top.map(link)}
      {GROUPS.map((g) => {
        const here = g.items.some((i) => isActive(pathname, i.href));
        const choice = saved[g.key];
        const open = typeof choice === "boolean" ? choice : here || g.key === "search";
        const panel = `${id}-${g.key}`;
        return (
          <div key={g.key} className="mt-1.5">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panel}
              onClick={() => save(g.key, !open)}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium transition-colors hover:bg-sidebar-accent/60 hover:text-foreground",
                here ? "text-foreground" : "text-muted-foreground",
              )}
            >
              <span className="flex-1">{g.label}</span>
              {here && !open && <span aria-hidden className="size-1.5 rounded-full" style={{ background: "var(--signal)" }} />}
              <ChevronDown aria-hidden className={cn("size-4 transition-transform motion-reduce:transition-none", !open && "-rotate-90")} />
            </button>
            <div id={panel} hidden={!open} className="ml-2.5 border-l border-sidebar-border pl-1.5">
              <div className="flex flex-col gap-0.5">{g.items.map(link)}</div>
            </div>
          </div>
        );
      })}
      <div className="mt-1.5 flex flex-col gap-0.5 border-t border-sidebar-border pt-2">{[...BOTTOM, ...(admin ? [ADMIN] : [])].map(link)}</div>
    </nav>
  );
}
