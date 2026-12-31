import type { Metadata } from "next";
import { ExternalLink, LogOut } from "lucide-react";
import Link from "next/link";
import { AdminNav } from "@/components/admin/nav";
import { Logo } from "@/components/logo";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Button } from "@/components/ui/button";
import { adminLogout } from "@/lib/admin-login-actions";
import { requireAdmin } from "@/lib/admin-session";

export const instant = false;
export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireAdmin();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-border bg-background">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 pt-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Logo href="/admin" />
            <span className="rounded-md border border-border px-1.5 py-0.5 text-xs font-medium text-muted-foreground">Admin</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <ThemeSwitcher compact />
            <Button asChild size="sm" variant="ghost" className="hidden sm:inline-flex"><Link href="/">Open JobTracker <ExternalLink /></Link></Button>
            <form action={adminLogout}><Button size="sm" variant="outline" type="submit"><LogOut /> Sign out</Button></form>
          </div>
          <AdminNav />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
