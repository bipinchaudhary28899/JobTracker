"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeftRight, LogOut, Menu, Plus, Settings, UserRound } from "lucide-react";
import { BrandIcon } from "@/components/brand-icons";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Logo } from "@/components/logo";
import { NotificationBell, type InboxData } from "@/components/notifications";
import { PremiumBadge } from "@/components/premium-badge";
import { useQuickActions } from "@/components/quick-actions";
import { SideNav } from "@/components/side-nav";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { logout } from "@/lib/auth/actions";
import { cn } from "@/lib/utils";

type User = { name: string; email: string; avatarUrl: string | null; premium: boolean };

/** `onNavigate` closes the phone panel this menu sits in. */
function UserMenu({ user, onNavigate }: { user: User; onNavigate?: () => void }) {
  const initials = user.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex w-full items-center gap-2.5 rounded-md p-1.5 text-left hover:bg-sidebar-accent/60">
        <Avatar className="size-8">
          {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
          <AvatarFallback className="bg-primary/15 text-xs text-primary">{initials}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-sm font-medium">{user.name}</p>
            {user.premium && <PremiumBadge className="h-4.5 px-1.5 text-[11px]" />}
          </div>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel className="truncate">{user.email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link href="/profile" onClick={onNavigate}><UserRound /> Profile</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link href="/settings" onClick={onNavigate}><Settings /> Settings</Link></DropdownMenuItem>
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
        {/* The list scrolls on short screens, so the name and Sign out below it stay in view. */}
        <div className="mt-5 min-h-0 flex-1 overflow-y-auto overscroll-contain scrollbar-thin"><SideNav admin={admin} wrap={wrap} /></div>
        <div className="pt-2"><UserMenu user={user} /></div>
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
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scrollbar-thin"><SideNav onNavigate={() => setOpen(false)} admin={admin} wrap={wrap} /></div>
              <div className="pt-2"><UserMenu user={user} onNavigate={() => setOpen(false)} /></div>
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
