import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter_Tight } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

// Brand type: Inter Tight (Bold for headlines, Regular for body).
const interTight = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3100"),
  title: { default: "JobTracker — Manifest Your Next Job.", template: "%s · JobTracker" },
  description: "Every application, interview and offer in one place. Keep your job-search streak alive.",
  applicationName: "JobTracker",
  // Added to an iPhone's Home Screen, the site opens full screen under this name.
  appleWebApp: { capable: true, title: "JobTracker", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  // The bar above the page. Dark is the default theme; ThemeProvider updates it when the theme is light.
  themeColor: "#0A0A0A",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: next-themes sets the theme class on <html> before React hydrates.
    <html lang="en" className={`${interTight.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full bg-background">
        <ThemeProvider>
          <TooltipProvider delayDuration={80}>{children}</TooltipProvider>
          <Toaster position="bottom-right" richColors />
        </ThemeProvider>
      </body>
    </html>
  );
}
