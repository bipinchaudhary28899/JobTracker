import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter_Tight } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

// Brand type: Inter Tight (Bold for headlines, Regular for body).
const interTight = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "JobTracker — Manifest Your Next Job.", template: "%s · JobTracker" },
  description: "Every application, interview and offer in one place. Keep your job-search streak alive.",
  applicationName: "JobTracker",
};

export const viewport: Viewport = { themeColor: "#0A0A0A" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`dark ${interTight.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full bg-background">
        <TooltipProvider delayDuration={80}>{children}</TooltipProvider>
        <Toaster theme="dark" position="bottom-right" richColors />
      </body>
    </html>
  );
}
