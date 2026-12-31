"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/people", label: "People" },
  { href: "/admin/manage", label: "Manage" },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="-mb-px flex w-full gap-5 text-sm">
      {TABS.map((t) => {
        const on = t.href === "/admin" ? path === t.href : path.startsWith(t.href);
        return (
          <Link
            key={t.href} href={t.href} aria-current={on ? "page" : undefined}
            className={cn("border-b-2 border-transparent pt-1 pb-2.5 font-medium text-muted-foreground hover:text-foreground", on && "border-primary text-foreground")}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
