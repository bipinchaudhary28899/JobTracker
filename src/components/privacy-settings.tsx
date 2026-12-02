"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { Loader2, LogOut, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { BrandIcon } from "@/components/brand-icons";
import { PasswordInput } from "@/components/password-input";
import { Row, Section } from "@/components/settings-form";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteMyAccount, type PrivacyState, saveNominee, signOutEverywhere } from "@/lib/privacy-actions";
import type { PrivacyOverview } from "@/lib/privacy-server";

function Errors({ errors }: { errors?: string[] }) {
  return <>{errors?.map((e) => <p key={e} className="text-xs text-destructive">{e}</p>)}</>;
}

/**
 * Deleting the account: the DPDP Act's withdrawal of consent and erasure in one step. Password
 * accounts re-enter their password; Google-only accounts type their email.
 */
export function DeleteAccountDialog({ hasPassword, email, trigger }: { hasPassword: boolean; email: string; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<PrivacyState, FormData>(deleteMyAccount, undefined);
  const fe = state?.fieldErrors ?? {};
  return (
    <>
      <span onClick={() => setOpen(true)}>
        {trigger ?? <Button variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10"><Trash2 /> Delete account</Button>}
      </span>
      <AlertDialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
        <AlertDialogContent>
          <form action={action}>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete your account and all of its data?</AlertDialogTitle>
              <AlertDialogDescription>
                Your applications, portals and saved passwords, interviews, activity, job profile, AI connections and settings are
                erased at once and can&rsquo;t be recovered. Download a backup first if you want to keep a copy. Only the one-year
                security log of sign-ins stays, as the law requires.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="my-4 space-y-1.5">
              {hasPassword ? (
                <>
                  <Label htmlFor="delete-password">Your password</Label>
                  <PasswordInput id="delete-password" name="password" autoComplete="current-password" />
                  <Errors errors={fe.password} />
                </>
              ) : (
                <>
                  <Label htmlFor="delete-confirm">Type <span className="font-mono">{email}</span> to confirm</Label>
                  <Input id="delete-confirm" name="confirm" autoComplete="off" spellCheck={false} />
                  <Errors errors={fe.confirm} />
                </>
              )}
              {state?.error && <p className="text-xs text-destructive">{state.error}</p>}
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel type="button" disabled={pending}>Keep my account</AlertDialogCancel>
              <Button type="submit" variant="destructive" disabled={pending}>
                {pending ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete everything
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function NomineeForm({ name, email }: { name: string; email: string }) {
  const [values, setValues] = useState({ name, email });
  const [state, setState] = useState<PrivacyState>(undefined);
  const [pending, start] = useTransition();
  const fe = state?.fieldErrors ?? {};
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      try {
        const r = await saveNominee(undefined, fd);
        setState(r);
        if (r?.ok) toast.success(values.name ? "Nominee saved" : "Nominee removed");
      } catch {
        toast.error("Couldn't reach the server. Nothing was changed.");
      }
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
      <div className="space-y-1">
        <Input name="nomineeName" value={values.name} onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))} placeholder="Nominee's name" maxLength={120} aria-label="Nominee's name" />
        <Errors errors={fe.nomineeName} />
      </div>
      <div className="space-y-1">
        <Input name="nomineeEmail" type="email" value={values.email} onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))} placeholder="Nominee's email" aria-label="Nominee's email" />
        <Errors errors={fe.nomineeEmail} />
      </div>
      <Button type="submit" variant="outline" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Save</Button>
    </form>
  );
}

export function PrivacySettingsCard({ overview, contactEmail }: { overview: PrivacyOverview; contactEmail: string | null }) {
  const [signingOut, startSignOut] = useTransition();
  return (
    <Section id="privacy" title="Privacy" description="Your rights under India's Digital Personal Data Protection Act, in one place.">
      <div className="space-y-6">
        <Row label="Privacy notice">
          <p className="text-sm">
            {overview.consentAt ? <>You agreed to the current notice on {overview.consentAt}.</> : <>You haven&rsquo;t agreed to the current notice yet.</>}{" "}
            <Link href="/privacy" className="underline underline-offset-4" target="_blank">Read it</Link>
            {" · "}
            <Link href="/privacy?lang=hi" className="underline underline-offset-4" target="_blank" lang="hi">हिंदी में पढ़ें</Link>
          </p>
        </Row>

        <Row label="Get a copy of your data" hint="One JSON file with everything in your account except saved portal passwords. More formats under Data below.">
          <Button variant="outline" size="sm" asChild>
            <a href="/api/backup" download><BrandIcon name="download" dot={false} /> Download my data</a>
          </Button>
        </Row>

        <Row label="Correct your data" hint="Edit anything where it appears: applications, portals, your job profile, or your name above.">
          <span className="sr-only">Edit in place</span>
        </Row>

        <Row label="Nominee" hint="If you die or can't act for yourself, this person can ask us to correct or delete your data. They don't get access to your account.">
          <NomineeForm name={overview.nomineeName} email={overview.nomineeEmail} />
        </Row>

        <Row label="Recent account activity" hint="Sign-ins and account events from the last year. If you don't recognise one, sign out everywhere.">
          {overview.recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border text-sm">
              {overview.recent.map((r) => (
                <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-3 py-2">
                  <span>{r.label} <span className="text-muted-foreground">· {r.device}</span></span>
                  <span className="text-xs text-muted-foreground tabular-nums">{r.when}{r.ip ? ` · ${r.ip}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
          <Button
            variant="outline" size="sm" className="mt-2" disabled={signingOut}
            onClick={() => {
              if (!confirm("Sign out on every device, including this one? AI connections stay connected; disconnect them above if needed.")) return;
              startSignOut(async () => {
                try {
                  await signOutEverywhere(); // redirects to the sign-in page
                } catch {
                  toast.error("Couldn't sign out everywhere. Try again.");
                }
              });
            }}
          >
            {signingOut ? <Loader2 className="animate-spin" /> : <LogOut />} Sign out everywhere
          </Button>
        </Row>

        <Row label="Questions or complaints">
          <p className="text-sm text-muted-foreground">
            {contactEmail ? <>Write to <a href={`mailto:${contactEmail}`} className="text-foreground underline underline-offset-4">{contactEmail}</a> or use </> : <>Use </>}
            the <Link href="/privacy#contact" className="text-foreground underline underline-offset-4">contact form</Link>. We reply within 30 days.
            If you&rsquo;re not satisfied, you can complain to the Data Protection Board of India.
          </p>
        </Row>

        <div className="rounded-lg border border-destructive/30 p-4">
          <p className="text-sm font-medium">Delete account</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Withdraws your consent and erases your account and everything in it, right away.</p>
          <div className="mt-3"><DeleteAccountDialog hasPassword={overview.hasPassword} email={overview.email} /></div>
        </div>
      </div>
    </Section>
  );
}
