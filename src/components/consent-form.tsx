"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import { BrandIcon } from "@/components/brand-icons";
import { NoticeSummary } from "@/components/privacy-notice";
import { DeleteAccountDialog } from "@/components/privacy-settings";
import { Button } from "@/components/ui/button";
import { logout } from "@/lib/auth/actions";
import { acceptPrivacy, cancelGoogleSignup, type PrivacyState } from "@/lib/privacy-actions";

const HEADINGS = {
  google: { title: "One last step", lead: "Before we create your account, please read how JobTracker handles your data." },
  existing: { title: "Please review our privacy notice", lead: "We now ask everyone to agree to our privacy notice. Nothing about your data has changed." },
  updated: { title: "We've updated our privacy notice", lead: "Please read what changed and agree to keep using JobTracker." },
} as const;

export function ConsentForm({ mode, name, email, hasPassword, next, contactEmail }: {
  mode: keyof typeof HEADINGS; name: string; email: string; hasPassword: boolean; next: string; contactEmail: string | null;
}) {
  const [state, action, pending] = useActionState<PrivacyState, FormData>(acceptPrivacy, undefined);
  const [agreed, setAgreed] = useState(false);
  const h = HEADINGS[mode];
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{h.title}</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">{h.lead}</p>
      <p className="mt-3 truncate text-xs text-muted-foreground">{mode === "google" ? "Signing up as" : "Signed in as"} {name} · {email}</p>

      <div className="mt-5 rounded-xl border border-border p-4">
        <NoticeSummary contactEmail={contactEmail} />
        <p className="mt-4 text-sm">
          <Link href="/privacy" target="_blank" className="font-medium underline underline-offset-4">Read the full privacy notice</Link>
          {" · "}
          <Link href="/privacy?lang=hi" target="_blank" lang="hi" className="underline underline-offset-4">हिंदी में पढ़ें</Link>
        </p>
      </div>

      <form action={action} className="mt-5 space-y-4">
        <input type="hidden" name="next" value={next} />
        <label className="flex cursor-pointer gap-3 text-sm">
          <input type="checkbox" name="agree" className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>I&rsquo;m 18 or older, and I agree to JobTracker processing my data as the privacy notice describes.</span>
        </label>
        {state?.error && <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>}
        <Button type="submit" className="w-full" disabled={!agreed || pending}>
          {pending && <Loader2 className="animate-spin" />}
          {mode === "google" ? "Agree and create account" : "Agree and continue"}
        </Button>
      </form>

      <div className="mt-6 border-t border-border pt-4 text-sm text-muted-foreground">
        {mode === "google" ? (
          <form action={cancelGoogleSignup} className="flex items-center justify-between gap-3">
            <span>Don&rsquo;t agree? We won&rsquo;t keep anything.</span>
            <Button type="submit" variant="ghost" size="sm">Cancel</Button>
          </form>
        ) : (
          <div className="space-y-3">
            <p>Don&rsquo;t agree? You can take a copy of your data and delete your account, or just sign out.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild>
                <a href="/api/backup" download><BrandIcon name="download" dot={false} /> Download my data</a>
              </Button>
              <DeleteAccountDialog
                hasPassword={hasPassword}
                email={email}
                trigger={<Button variant="outline" size="sm" className="border-destructive/40 text-destructive hover:bg-destructive/10">Delete account</Button>}
              />
              <form action={logout}><Button type="submit" variant="ghost" size="sm">Sign out</Button></form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
