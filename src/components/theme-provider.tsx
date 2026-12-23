"use client";

import { useEffect } from "react";
import { ThemeProvider as NextThemes, useTheme } from "next-themes";

/** Matches the phone's status bar to the theme chosen in the app, not the device's (--background in globals.css). */
function StatusBarColor() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    if (!resolvedTheme) return;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", resolvedTheme === "light" ? "#F7F6F2" : "#0A0A0A");
  }, [resolvedTheme]);
  return null;
}

/**
 * Light / dark / system theme. Dark stays the default (the JobTracker brand); people can switch to
 * Light ("Paper & Emerald") or follow their device in Settings › Appearance or the account menu.
 * The choice is kept in localStorage and applied before paint, so there's no flash.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemes attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange themes={["light", "dark"]}>
      <StatusBarColor />
      {children}
    </NextThemes>
  );
}
