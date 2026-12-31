import { useState } from "react";
import { Image, KeyboardAvoidingView, Linking, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError, DEFAULT_API_URL, errorMessage, getServerUrl, privacyNoticeUrl, setServerUrl } from "../api";
import { useAuth } from "../auth";
import { BrandIcon } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import { Button, Chip, ErrorBox, Field, H1, Muted, PasswordField, Sheet } from "../components/ui";
import { C, TRACKS } from "../theme";

function Logo() {
  return (
    <Image
      source={require("../../assets/brand/logo-tagline.png")}
      style={{ width: 260, height: 260 * (588 / 2400), marginLeft: -14, alignSelf: "flex-start" }}
      resizeMode="contain"
      accessibilityLabel="JobTracker. Manifest Your Next Job."
    />
  );
}

/** Lets a real phone point at the Mac's LAN address (or a deployed server). */
function ServerSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [url, setUrl] = useState(getServerUrl());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async (value: string) => {
    setBusy(true);
    setErr(null);
    try {
      await setServerUrl(value);
      onClose();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Server">
      <View style={{ gap: 14 }}>
        <Muted style={{ lineHeight: 19 }}>
          The address of your JobTracker server. On a phone, use your computer's network address, e.g. http://192.168.1.20:3100.
        </Muted>
        <Field label="Server address" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://jobtracker.example.com" />
        {err ? <ErrorBox message={err} /> : null}
        <Button title="Test & save" loading={busy} onPress={() => save(url)} disabled={!url.trim()} />
        {url !== DEFAULT_API_URL ? <Button title="Use default" variant="ghost" onPress={() => { setUrl(DEFAULT_API_URL); save(DEFAULT_API_URL); }} /> : null}
      </View>
    </Sheet>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const [server, setServer] = useState(false);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 24, gap: 18, flexGrow: 1, justifyContent: "center" }} keyboardShouldPersistTaps="handled">
          <Logo />
          {children}
          <Pressable onPress={() => setServer(true)} hitSlop={10} style={{ alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }} accessibilityRole="button" accessibilityLabel="Server settings">
            <BrandIcon name="globe" size={14} color={C.faint} dot="transparent" />
            <Muted style={{ fontSize: 12, color: C.faint }}>Server settings</Muted>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
      {server ? <ServerSheet visible onClose={() => setServer(false)} /> : null}
    </SafeAreaView>
  );
}

export function LoginScreen({ onSignup }: { onSignup: () => void }) {
  const { signIn, notice } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!email.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
    } catch (e) {
      setError(errorMessage(e, "Sign-in failed."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell>
      <View style={{ gap: 4, marginTop: 8 }}>
        <H1>Welcome back</H1>
        <Muted>Pick up your streak where you left it.</Muted>
      </View>
      {notice ? <Text style={{ color: C.warn, fontSize: 13 }}>{notice}</Text> : null}
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" placeholder="you@example.com" returnKeyType="next" />
      <PasswordField label="Password" value={password} onChangeText={setPassword} autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={submit} />
      {error ? <ErrorBox message={error} /> : null}
      <Button title="Sign in" onPress={submit} loading={busy} disabled={!email.trim() || !password} />
      <Pressable onPress={onSignup} hitSlop={8} accessibilityRole="button">
        <Text style={{ color: C.muted, textAlign: "center" }}>New here? <Text style={{ color: C.primary, fontWeight: "600" }}>Create an account</Text></Text>
      </Pressable>
    </Shell>
  );
}

const openNotice = (lang: "en" | "hi" = "en") => Linking.openURL(privacyNoticeUrl(lang)).catch(() => {});

/**
 * "I'm 18 or older and agree to the privacy notice" (DPDP Act consent): unticked until tapped.
 * The notice link sits outside the tap area so ticking the box never opens the browser.
 */
function ConsentCheck({ value, onChange, error, link = false }: { value: boolean; onChange: (v: boolean) => void; error?: string; link?: boolean }) {
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        onPress={() => onChange(!value)}
        style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: value }}
        accessibilityLabel="I'm 18 or older, and I agree to the privacy notice"
      >
        <View style={{ width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: value ? C.primary : C.border, backgroundColor: value ? C.primary : "transparent", alignItems: "center", justifyContent: "center", marginTop: 1 }}>
          {value ? <Text style={{ color: C.primaryText, fontSize: 13, fontWeight: "800", lineHeight: 15 }}>✓</Text> : null}
        </View>
        <Text style={{ flex: 1, color: C.muted, lineHeight: 20 }}>
          I&apos;m 18 or older, and I agree to JobTracker processing my data as the privacy notice describes.
        </Text>
      </Pressable>
      {link ? (
        <Pressable onPress={() => openNotice()} hitSlop={8} style={{ alignSelf: "flex-start", marginLeft: 30 }} accessibilityRole="link">
          <Text style={{ color: C.primary, fontWeight: "600" }}>Read the privacy notice</Text>
        </Pressable>
      ) : null}
      {error ? <Text style={{ color: C.danger, fontSize: 12 }}>{error}</Text> : null}
    </View>
  );
}

const SUMMARY: [string, string][] = [
  ["What we keep", "your account details, the job-search records you enter (applications, portals, interviews, notes, salary figures, your own LinkedIn posts), your resumes, your job profile and saved answers, and a one-year log of sign-ins."],
  ["Why", "only to run your tracker and reminders, show how your year compares with other users (totals only, never your name or numbers), let the people who run JobTracker see how your search is going in numbers, and run any AI connections you turn on. No ads, no selling, no AI training."],
  ["Where", "stored by Supabase (Tokyo) and served by Vercel (US)."],
  ["Your control", "download, correct or delete everything at any time. Deleting takes effect at once."],
  ["Questions or complaints", "use the contact form on the privacy notice page. We reply within 30 days."],
];

/** Shown after sign-in until the student agrees to the current privacy notice. */
export function ConsentScreen() {
  const { me, acceptPrivacy, signOut, deleteAccount } = useAuth();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const agree = async () => {
    setBusy(true);
    setError(null);
    try {
      await acceptPrivacy();
    } catch (e) {
      setError(errorMessage(e, "Couldn't save that. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(confirmEmail);
    } catch (e) {
      setError(errorMessage(e, "Couldn't delete the account."));
      setBusy(false);
    }
  };
  return (
    <Shell>
      <View style={{ gap: 4, marginTop: 8 }}>
        <H1>Please review our privacy notice</H1>
        <Muted>Signed in as {me?.user.email}. Agree to keep using JobTracker.</Muted>
      </View>
      <View style={{ gap: 10, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 14 }}>
        {[...(me?.privacy?.changes ? [["What changed", me.privacy.changes]] : []), ...SUMMARY].map(([k, v]) => (
          <Text key={k} style={{ color: C.muted, lineHeight: 20 }}><Text style={{ color: C.text, fontWeight: "600" }}>{k}: </Text>{v}</Text>
        ))}
        <Text style={{ color: C.muted }}>
          <Text style={{ color: C.primary, fontWeight: "600" }} onPress={() => openNotice()}>Read the full notice</Text>
          {"  ·  "}
          <Text style={{ color: C.primary }} onPress={() => openNotice("hi")}>हिंदी में पढ़ें</Text>
        </Text>
      </View>
      <ConsentCheck value={agreed} onChange={setAgreed} />
      {error ? <ErrorBox message={error} /> : null}
      <Button title="Agree and continue" onPress={agree} loading={busy && !deleting} disabled={!agreed || busy} />
      {deleting ? (
        <View style={{ gap: 10 }}>
          <Muted>Deleting erases your account and everything in it, right away.</Muted>
          <Field
            label="Type your registered email to confirm"
            value={confirmEmail} onChangeText={setConfirmEmail} placeholder="you@example.com"
            autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="off"
          />
          <Button
            title="Delete account permanently" variant="danger" onPress={remove} loading={busy}
            disabled={busy || !confirmEmail.trim()}
          />
          <Button title="Cancel" variant="ghost" onPress={() => setDeleting(false)} disabled={busy} />
        </View>
      ) : (
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 8 }}>
          <Button title="Sign out" variant="ghost" onPress={signOut} disabled={busy} />
          <Button title="Delete account instead" variant="ghost" onPress={() => { setConfirmEmail(""); setDeleting(true); }} disabled={busy} />
        </View>
      )}
    </Shell>
  );
}

export function SignupScreen({ onLogin }: { onLogin: () => void }) {
  const { signUp } = useAuth();
  const [consent, setConsent] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [track, setTrack] = useState("software");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  const mismatch = confirm.length > 0 && confirm !== password;
  const weak = password.length > 0 && (password.length < 8 || !/[a-z]/i.test(password) || !/\d/.test(password));
  const submit = async () => {
    if (password !== confirm) {
      setFieldErrors({ confirmPassword: ["Passwords don't match."] });
      return;
    }
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      await signUp({ name: name.trim(), email: email.trim(), password, confirmPassword: confirm, track, consent });
    } catch (e) {
      setError(errorMessage(e, "Sign-up failed."));
      if (e instanceof ApiError) setFieldErrors(e.fieldErrors ?? {});
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell>
      <View style={{ gap: 4, marginTop: 8 }}>
        <H1>Create your account</H1>
        <Muted>Start tracking your job search in under a minute.</Muted>
      </View>
      <Field label="Full name" value={name} onChangeText={setName} error={fieldErrors.name?.[0]} autoCapitalize="words" autoComplete="name" textContentType="name" />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" error={fieldErrors.email?.[0]} />
      <PasswordField
        label="Password"
        value={password}
        onChangeText={setPassword}
        autoComplete="new-password"
        textContentType="newPassword"
        error={fieldErrors.password?.[0] ?? (weak ? "At least 8 characters with a letter and a number." : undefined)}
        placeholder="8+ characters, a letter and a number"
      />
      <PasswordField
        label="Re-enter password"
        value={confirm}
        onChangeText={setConfirm}
        autoComplete="new-password"
        textContentType="newPassword"
        error={mismatch ? "Passwords don't match." : fieldErrors.confirmPassword?.[0]}
      />
      <View style={{ gap: 8 }}>
        <Muted>What kind of jobs are you looking for?</Muted>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {TRACKS.map((t) => <Chip key={t.key} label={t.label} active={track === t.key} onPress={() => setTrack(t.key)} />)}
        </View>
      </View>
      <ConsentCheck value={consent} onChange={setConsent} error={fieldErrors.consent?.[0]} link />
      {error ? <ErrorBox message={error} /> : null}
      <Button title="Create account" onPress={submit} loading={busy} disabled={!name.trim() || !email.trim() || !password || !confirm || mismatch || weak || !consent} />
      <Pressable onPress={onLogin} hitSlop={8} accessibilityRole="button">
        <Text style={{ color: C.muted, textAlign: "center" }}>Already have an account? <Text style={{ color: C.primary, fontWeight: "600" }}>Sign in</Text></Text>
      </Pressable>
    </Shell>
  );
}
