"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/native-select";
import { continueAs, forgetSavedAccount, login, signup, type AuthState } from "@/lib/auth/actions";
import { TRACKS } from "@/lib/tracks";

const GOOGLE_ERRORS: Record<string, string> = {
  google_not_configured: "Google sign-in is not set up on this server yet. Use email and password.",
  google_state: "Google sign-in expired. Please try again.",
  google_token: "Google sign-in failed. Please try again.",
  google_verify: "Could not verify your Google account.",
  google_email: "Your Google email is not verified.",
  remembered_ended: "That saved sign-in has ended. Sign in with your password to save it again.",
};

export type SavedAccount = { userId: string; name: string; email: string };

const NOTICES: Record<string, string> = {
  deleted: "Your account and all of its data were deleted.",
  signedout: "You've been signed out on every device.",
};

export function AuthForm({
  mode, error: urlError, notice, saved = [], currentUserId, switching = false,
}: {
  mode: "login" | "signup";
  error?: string;
  notice?: string;
  /** Accounts saved on this device with "Remember me" (login only). */
  saved?: SavedAccount[];
  currentUserId?: string;
  /** Opened from the account menu's "Switch account" while signed in. */
  switching?: boolean;
}) {
  const [state, action, pending] = useActionState<AuthState, FormData>(mode === "login" ? login : signup, undefined);
  const fe = state?.fieldErrors ?? {};
  const err = state?.error ?? (urlError ? GOOGLE_ERRORS[urlError] : undefined);
  const info = notice ? NOTICES[notice] : undefined;
  const showSaved = mode === "login" && saved.length > 0;

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">
        {mode === "signup" ? "Create your account" : switching ? "Switch account" : "Welcome back"}
      </h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        {mode === "signup"
          ? "Start tracking your job search in under a minute."
          : switching
            ? "Pick an account saved on this device, or sign in to another one."
            : showSaved
              ? "Continue with a saved account, or sign in to another one."
              : "Pick up your streak where you left it."}
      </p>

      {info && <p className="mt-5 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-sm">{info}</p>}

      {showSaved && (
        <ul className="mt-6 space-y-2" aria-label="Accounts saved on this device">
          {saved.map((a) => (
            <SavedAccountRow key={a.userId} account={a} current={a.userId === currentUserId} switching={switching} />
          ))}
        </ul>
      )}
      {showSaved && err === GOOGLE_ERRORS.remembered_ended && (
        <p className="mt-3 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{err}</p>
      )}

      {showSaved && (
        <div className="mt-6 flex items-center gap-3 text-xs text-muted-foreground">
          <div className="h-px flex-1 bg-border" /> or use another account <div className="h-px flex-1 bg-border" />
        </div>
      )}

      <Button asChild variant="outline" className={showSaved ? "mt-6 w-full" : "mt-7 w-full"}>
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
        {mode === "login" && (
          <label className="flex cursor-pointer gap-3 text-sm">
            <input type="checkbox" name="remember" defaultChecked className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" />
            <span>
              Remember me on this device
              <span className="mt-0.5 block text-xs text-muted-foreground">
                Stay signed in for 30 days and switch back to this account in one click. Leave it off on a shared computer.
              </span>
            </span>
          </label>
        )}
        {err && !(showSaved && err === GOOGLE_ERRORS.remembered_ended) && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{err}</p>
        )}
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

      {switching ? (
        <p className="mt-6 text-center text-sm text-muted-foreground">
          <Link href="/" className="font-medium text-foreground underline-offset-4 hover:underline">Back to the dashboard</Link>
        </p>
      ) : (
        <p className="mt-6 text-center text-sm text-muted-foreground">
          {mode === "login" ? "New here? " : "Already have an account? "}
          <Link href={mode === "login" ? "/signup" : "/login"} className="font-medium text-foreground underline-offset-4 hover:underline">
            {mode === "login" ? "Create an account" : "Sign in"}
          </Link>
        </p>
      )}
    </div>
  );
}

function SavedAccountRow({ account, current, switching }: { account: SavedAccount; current: boolean; switching: boolean }) {
  const initial = (account.name.trim()[0] ?? account.email[0] ?? "?").toUpperCase();
  return (
    <li className="flex items-center gap-3 rounded-lg border px-3 py-2.5">
      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/15 text-sm font-semibold text-primary">
        {initial}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{account.name}</span>
        <span className="block truncate text-xs text-muted-foreground">{account.email}</span>
      </span>
      {current ? (
        <Button asChild size="sm" variant="outline"><Link href="/">Signed in</Link></Button>
      ) : (
        <form action={continueAs}>
          <input type="hidden" name="userId" value={account.userId} />
          {switching && <input type="hidden" name="switching" value="1" />}
          <Button type="submit" size="sm" aria-label={`Continue as ${account.name}`}>Continue</Button>
        </form>
      )}
      <form action={forgetSavedAccount}>
        <input type="hidden" name="userId" value={account.userId} />
        {switching && <input type="hidden" name="switching" value="1" />}
        <Button type="submit" size="sm" variant="ghost" className="text-muted-foreground" aria-label={`Remove ${account.name} from this device`}>
          Remove
        </Button>
      </form>
    </li>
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

