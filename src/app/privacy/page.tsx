import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { PrivacyContactForm } from "@/components/privacy-contact-form";
import { type NoticeLang, PrivacyNotice } from "@/components/privacy-notice";
import { getSession } from "@/lib/auth/session";
import { privacyContact } from "@/lib/privacy";
import { cn } from "@/lib/utils";

export const instant = false;
export const metadata: Metadata = {
  title: "Privacy notice",
  description: "What JobTracker collects, why, who handles it, how long it's kept, and your rights under India's DPDP Act.",
};

/** The public privacy notice (English or Hindi) with the privacy contact form. Open to everyone. */
export default async function PrivacyPage({ searchParams }: PageProps<"/privacy">) {
  const { lang: raw } = await searchParams;
  const lang: NoticeLang = raw === "hi" ? "hi" : "en";
  const signedIn = !!(await getSession());
  const contact = privacyContact();
  const tab = (l: NoticeLang, label: string) => (
    <Link
      href={l === "hi" ? "/privacy?lang=hi" : "/privacy"}
      lang={l}
      aria-current={lang === l ? "page" : undefined}
      className={cn("rounded-md px-2.5 py-1 text-sm", lang === l ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
    >
      {label}
    </Link>
  );
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-border bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Logo />
          <nav className="flex items-center gap-1" aria-label="Language">
            {tab("en", "English")}
            {tab("hi", "हिंदी")}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <PrivacyNotice lang={lang} contact={contact} />
        <section id="contact" className="mt-12 scroll-mt-20 rounded-xl border border-border p-5">
          <h2 className="text-lg font-semibold tracking-tight" lang={lang}>
            {lang === "hi" ? "हमसे संपर्क करें" : "Contact us about your data"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground" lang={lang}>
            {lang === "hi"
              ? "अपने डाटा की प्रति, सुधार, मिटाने, नॉमिनी या शिकायत के लिए लिखें। हम 30 दिनों के भीतर ईमेल से जवाब देते हैं।"
              : "Ask for a copy, a correction or erasure, tell us about a nominee, or raise a complaint. We reply by email within 30 days."}
          </p>
          <PrivacyContactForm lang={lang} />
        </section>
        <p className="mt-8 text-center text-sm text-muted-foreground">
          <Link href={signedIn ? "/" : "/login"} className="underline underline-offset-4">{signedIn ? "Back to JobTracker" : "Sign in to JobTracker"}</Link>
        </p>
      </main>
    </div>
  );
}
