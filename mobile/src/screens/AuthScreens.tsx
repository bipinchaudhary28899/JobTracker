import { useState } from "react";
import { Image, KeyboardAvoidingView, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError, DEFAULT_API_URL, errorMessage, getServerUrl, setServerUrl } from "../api";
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

export function SignupScreen({ onLogin }: { onLogin: () => void }) {
  const { signUp } = useAuth();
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
      await signUp({ name: name.trim(), email: email.trim(), password, confirmPassword: confirm, track });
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
      {error ? <ErrorBox message={error} /> : null}
      <Button title="Create account" onPress={submit} loading={busy} disabled={!name.trim() || !email.trim() || !password || !confirm || mismatch || weak} />
      <Pressable onPress={onLogin} hitSlop={8} accessibilityRole="button">
        <Text style={{ color: C.muted, textAlign: "center" }}>Already have an account? <Text style={{ color: C.primary, fontWeight: "600" }}>Sign in</Text></Text>
      </Pressable>
    </Shell>
  );
}
