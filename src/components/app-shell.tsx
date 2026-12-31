"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ArrowLeftRight, LogOut, Menu, Plus, Settings, UserRound } from "lucide-react";
import { BrandIcon, type BrandIconName } from "@/components/brand-icons";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Logo } from "@/components/logo";
import { NotificationBell, type InboxData } from "@/components/notifications";
import { useQuickActions } from "@/components/quick-actions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { logout } from "@/lib/auth/actions";
import { cn } from "@/lib/utils";

const NAV: { href: string | null; label: string; icon: BrandIconName; soon?: boolean }[] = [
  { href: "/", label: "Dashboard", icon: "dashboard" },
  { href: "/tasks", label: "Daily Tasks", icon: "streak" },
  { href: "/applications", label: "Applications", icon: "applied" },
  { href: "/portals", label: "Career Portals", icon: "company" },
  { href: "/interviews", label: "Interviews", icon: "interview" },
  { href: "/openings", label: "Openings", icon: "search" },
  { href: "/resumes", label: "Resumes", icon: "resume" },
  { href: "/referrals", label: "Referrals", icon: "target" },
  { href: "/contacts", label: "Contacts", icon: "profile" },
  { href: "/activity", label: "Activity Log", icon: "activity" },
  { href: "/analytics", label: "Analytics", icon: "stats" },
  { href: "/linkedin", label: "LinkedIn Analysis", icon: "notes" },
  { href: "/salary", label: "Salary", icon: "salary" },
  { href: "/achievements", label: "Achievements", icon: "trophy" },
  { href: "/calendar", label: "Calendar", icon: "calendar" },
  { href: "/profile", label: "Profile", icon: "profile" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

type User = { name: string; email: string; avatarUrl: string | null };

// Shown only to admins (users.role = 'admin'); the panel has its own sign-in (/admin/login).
const ADMIN_NAV = { href: "/admin", label: "Admin", icon: "target" as BrandIconName };

// Only in the last week of December (src/lib/wrap.ts); the panel has its own sign-in (/admin/login).
const wrapNav = (year: number) => ({ href: "/wrap", label: `${year} Wrap`, icon: "trophy" as BrandIconName });

function NavLinks({ onNavigate, admin = false, wrap = null }: { onNavigate?: () => void; admin?: boolean; wrap?: number | null }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-0.5">
      {[...(wrap ? [wrapNav(wrap)] : []), ...NAV, ...(admin ? [ADMIN_NAV] : [])].map((item: (typeof NAV)[number]) => {
        const active = item.href && (item.href === "/" ? pathname === "/" : pathname.startsWith(item.href));
        const cls = cn(
          "group flex items-center gap-3 rounded-md px-2.5 py-2 text-sm transition-colors",
          active ? "bg-sidebar-accent text-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
          !item.href && "cursor-not-allowed opacity-50 hover:bg-transparent hover:text-muted-foreground",
        );
        const inner = (
          <>
            <BrandIcon name={item.icon} className={cn("size-[18px]", active ? "text-foreground" : "")} dot={active ? "var(--signal)" : false} />
            <span className="flex-1">{item.label}</span>
            {item.soon && (
              <span className="rounded border border-border px-1.5 text-[10px] uppercase tracking-wide">Soon</span>
            )}
          </>
        );
        return item.href ? (
          <Link key={item.label} href={item.href} className={cls} onClick={onNavigate}>{inner}</Link>
        ) : (
          <span key={item.label} className={cls} aria-disabled>{inner}</span>
        );
      })}
    </nav>
  );
}

function UserMenu({ user }: { user: User }) {
  const initials = user.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex w-full items-center gap-2.5 rounded-md p-1.5 text-left hover:bg-sidebar-accent/60">
        <Avatar className="size-8">
          {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
          <AvatarFallback className="bg-primary/15 text-xs text-primary">{initials}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel className="truncate">{user.email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link href="/profile"><UserRound /> Profile</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link href="/settings"><Settings /> Settings</Link></DropdownMenuItem>
        <DropdownMenuSeparator />
        <div className="px-2 py-1.5">
          <p className="mb-1.5 text-xs text-muted-foreground">Theme</p>
          <ThemeSwitcher className="w-full justify-between" compact />
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link href="/login?switch=1"><ArrowLeftRight /> Switch account</Link></DropdownMenuItem>
        <form action={logout}>
          <DropdownMenuItem asChild>
            <button type="submit" className="w-full"><LogOut /> Sign out</button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function QuickButtons({ compact = false }: { compact?: boolean }) {
  const { openApplication, openActivity } = useQuickActions();
  return (
    <div className={cn("flex gap-2", !compact && "flex-col")}>
      <Button size={compact ? "sm" : "default"} onClick={() => openApplication()} className="justify-start">
        <Plus /> {compact ? "Add" : "Add application"}
      </Button>
      <Button size={compact ? "sm" : "default"} variant="outline" onClick={() => openActivity()} className="justify-start">
        <BrandIcon name="activity" dot={false} /> {compact ? "Log" : "Log activity"}
      </Button>
    </div>
  );
}

export function AppShell({ user, inbox, admin = false, wrap = null, children }: { user: User; inbox: InboxData; admin?: boolean; wrap?: number | null; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-3 py-4 lg:flex">
        <div className="flex items-center justify-between gap-2 pb-5 pl-1.5">
          <Logo />
          <NotificationBell inbox={inbox} side="right" align="start" className="size-8" />
        </div>
        <QuickButtons />
        <div className="mt-5 flex-1"><NavLinks admin={admin} wrap={wrap} /></div>
        <UserMenu user={user} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-background/80 px-4 py-2.5 backdrop-blur lg:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open menu"><Menu /></Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-64 bg-sidebar p-4">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <div className="pb-5"><Logo /></div>
              <NavLinks onNavigate={() => setOpen(false)} admin={admin} wrap={wrap} />
              <div className="mt-auto"><UserMenu user={user} /></div>
            </SheetContent>
          </Sheet>
          <Logo />
          <div className="ml-auto flex items-center gap-1.5">
            <NotificationBell inbox={inbox} />
            <QuickButtons compact />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
