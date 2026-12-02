"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/native-select";
import { login, signup, type AuthState } from "@/lib/auth/actions";
import { TRACKS } from "@/lib/tracks";

const GOOGLE_ERRORS: Record<string, string> = {
  google_not_configured: "Google sign-in is not set up on this server yet. Use email and password.",
  google_state: "Google sign-in expired. Please try again.",
  google_token: "Google sign-in failed. Please try again.",
  google_verify: "Could not verify your Google account.",
  google_email: "Your Google email is not verified.",
};

const NOTICES: Record<string, string> = {
  deleted: "Your account and all of its data were deleted.",
  signedout: "You've been signed out on every device.",
};

export function AuthForm({ mode, error: urlError, notice }: { mode: "login" | "signup"; error?: string; notice?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(mode === "login" ? login : signup, undefined);
  const fe = state?.fieldErrors ?? {};
  const err = state?.error ?? (urlError ? GOOGLE_ERRORS[urlError] : undefined);
  const info = notice ? NOTICES[notice] : undefined;

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">
        {mode === "login" ? "Welcome back" : "Create your account"}
      </h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        {mode === "login" ? "Pick up your streak where you left it." : "Start tracking your job search in under a minute."}
      </p>

      {info && <p className="mt-5 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-sm">{info}</p>}

      <Button asChild variant="outline" className="mt-7 w-full">
        <a href="/api/auth/google">
          <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
            <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.3 12 2.3 6.7 2.3 2.4 6.6 2.4 11.9s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z" />
          </svg>
          Continue with Google
        </a>
      </Button>

      <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
        <div className="h-px flex-1 bg-border" /> or <div className="h-px flex-1 bg-border" />
      </div>

      <form action={action} className="space-y-4">
        {mode === "signup" && (
          <Field id="name" label="Full name" error={fe.name}>
            <Input id="name" name="name" autoComplete="name" placeholder="Your name" required />
          </Field>
        )}
        <Field id="email" label="Email" error={fe.email}>
          <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@college.edu" required />
        </Field>
        {mode === "signup" && (
          <Field id="track" label="What kind of jobs are you looking for?" error={fe.track}>
            <NativeSelect id="track" name="track" defaultValue="software">
              {TRACKS.map((t) => <option key={t.key} value={t.key}>{t.label} — {t.blurb}</option>)}
            </NativeSelect>
          </Field>
        )}
        <Field id="password" label="Password" error={fe.password}>
          <PasswordInput id="password" name="password" autoComplete={mode === "login" ? "current-password" : "new-password"} />
        </Field>
        {mode === "signup" && (
          <Field id="confirmPassword" label="Re-enter password" error={fe.confirmPassword}>
            <PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" />
          </Field>
        )}
        {mode === "signup" && (
          <div className="space-y-1.5">
            <label className="flex cursor-pointer gap-3 text-sm text-muted-foreground">
              <input type="checkbox" name="consent" required className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" />
              <span>
                I&rsquo;m 18 or older, and I agree to JobTracker processing my data as the{" "}
                <Link href="/privacy" target="_blank" className="font-medium text-foreground underline underline-offset-4">privacy notice</Link> describes.
              </span>
            </label>
            {fe.consent?.map((e) => <p key={e} className="text-xs text-destructive">{e}</p>)}
          </div>
        )}
        {err && <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{err}</p>}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {mode === "login" ? "Sign in" : "Create account"}
        </Button>
      </form>

      {mode === "signup" && (
        <p className="mt-3 text-center text-xs text-muted-foreground">
          With Google, you&rsquo;ll see the privacy notice before your account is created.
        </p>
      )}

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {mode === "login" ? "New here? " : "Already have an account? "}
        <Link href={mode === "login" ? "/signup" : "/login"} className="font-medium text-foreground underline-offset-4 hover:underline">
          {mode === "login" ? "Create an account" : "Sign in"}
        </Link>
      </p>
    </div>
  );
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string[]; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error?.map((e) => (
        <p key={e} className="text-xs text-destructive">{e}</p>
      ))}
    </div>
  );
}

