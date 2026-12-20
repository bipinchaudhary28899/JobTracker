"use client";

import { ThemeProvider as NextThemes } from "next-themes";

/**
 * Light / dark / system theme. Dark stays the default (the JobTracker brand); people can switch to
 * Light ("Paper & Emerald") or follow their device in Settings › Appearance or the account menu.
 * The choice is kept in localStorage and applied before paint, so there's no flash.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemes attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange themes={["light", "dark"]}>
      {children}
    </NextThemes>
  );
}
