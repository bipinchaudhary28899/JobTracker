import { useRoute, type RouteProp } from "@react-navigation/native";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { api, ApiError, errorMessage, type Portal } from "../api";
import { BrandIcon } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import {
  Button, Card, Chip, ErrorBox, ErrorState, Field, FormScroll, Loading, Muted, PasswordField, SectionTitle, Toggle, useToast,
} from "../components/ui";
import { useNav, type RootStackParams } from "../nav";
import { C, fmtDate } from "../theme";
import { useLoad } from "../useLoad";

type PortalFull = Portal & { has_password?: boolean; notes?: string | null; is_preset?: boolean; first_explored?: string | null };

const CATEGORIES = ["Job Board", "Company Careers", "Startup", "Remote", "Community", "Other"];
const SIGN_IN_METHODS = ["Email + password", "Google", "LinkedIn", "OTP", "No account (form only)"];

const withScheme = (u: string) => (u && !/^https?:\/\//i.test(u) ? `https://${u}` : u);

export function PortalEditScreen() {
  const nav = useNav();
  const toast = useToast();
  const id = useRoute<RouteProp<RootStackParams, "PortalEdit">>().params?.id;
  const { data, error, reload } = useLoad<PortalFull | null>(
    async () => {
      if (!id) return null;
      const p = (await api<{ portals: PortalFull[] }>("/portals")).portals.find((x) => x.id === id);
      if (!p) throw new ApiError("This portal no longer exists.", 404);
      return p;
    },
    "Couldn't load this portal.",
  );
  const portal = data ?? null;

  // Portal details
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [category, setCategory] = useState("Company Careers");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  // Saved login
  const [loginEmail, setLoginEmail] = useState("");
  const [loginUsername, setLoginUsername] = useState("");
  const [signInMethod, setSignInMethod] = useState("");
  const [password, setPassword] = useState("");
  const [clearPassword, setClearPassword] = useState(false);
  const [savingLogin, setSavingLogin] = useState(false);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [visiting, setVisiting] = useState(false);

  // Fill the form once, when the portal first loads (later refreshes keep the user's edits).
  const filled = useRef(false);
  useEffect(() => {
    if (!portal || filled.current) return;
    filled.current = true;
    setName(portal.name);
    setUrl(portal.url ?? "");
    setCategory(portal.category);
    setNotes(portal.notes ?? "");
    setLoginEmail(portal.login_email ?? "");
    setLoginUsername(portal.login_username ?? "");
    setSignInMethod(portal.sign_in_method ?? "");
  }, [portal]);

  useEffect(() => {
    nav.setOptions({ title: id ? (portal?.name ?? "Portal") : "Add portal" });
  }, [nav, id, portal?.name]);

  const save = async () => {
    setSaving(true);
    setFormError(null);
    setFieldErrors({});
    const body = { name: name.trim(), url: withScheme(url.trim()), category, notes: notes.trim() };
    try {
      if (id) {
        await api(`/portals/${id}`, { method: "PATCH", body });
        toast("Portal updated");
        reload();
      } else {
        await api("/portals", { method: "POST", body });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        toast(`Added ${body.name}`);
        nav.goBack();
      }
    } catch (e) {
      setFormError(errorMessage(e, "Couldn't save the portal."));
      if (e instanceof ApiError) setFieldErrors(e.fieldErrors ?? {});
    } finally {
      setSaving(false);
    }
  };

  const saveLogin = async () => {
    if (!id) return;
    setSavingLogin(true);
    try {
      await api(`/portals/${id}/credentials`, {
        method: "PUT",
        body: {
          loginEmail: loginEmail.trim(),
          loginUsername: loginUsername.trim(),
          signInMethod: signInMethod.trim(),
          password: clearPassword ? "" : password,
          clearPassword,
        },
      });
      toast("Login saved");
      setPassword("");
      setClearPassword(false);
      setRevealed(null);
      reload();
    } catch (e) {
      toast(errorMessage(e, "Couldn't save the login."), "error");
    } finally {
      setSavingLogin(false);
    }
  };

  const reveal = async () => {
    if (!id) return;
    if (revealed !== null) return setRevealed(null);
    setRevealing(true);
    try {
      const r = await api<{ ok: boolean; password: string }>(`/portals/${id}/credentials`);
      setRevealed(r.password);
    } catch (e) {
      toast(errorMessage(e, "Couldn't reveal the password."), "error");
    } finally {
      setRevealing(false);
    }
  };

  const copy = async () => {
    if (revealed === null) return;
    await Clipboard.setStringAsync(revealed);
    toast("Password copied");
  };

  const openPortal = () => {
    if (!portal?.url) return;
    WebBrowser.openBrowserAsync(portal.url).catch(() => toast("Couldn't open the link.", "error"));
  };

  const logVisit = async () => {
    if (!portal) return;
    setVisiting(true);
    try {
      await api(`/portals/${portal.id}/visit`, { method: "POST" });
      toast(`Logged a visit to ${portal.name}`);
      reload();
    } catch (e) {
      toast(errorMessage(e, "Couldn't log the visit."), "error");
    } finally {
      setVisiting(false);
    }
  };

  const remove = () => {
    if (!portal) return;
    Alert.alert("Delete portal?", `${portal.name} will be removed. Applications linked to it stay, but lose the link. This can't be undone.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          try {
            await api(`/portals/${portal.id}`, { method: "DELETE" });
            toast(`Removed ${portal.name}`);
            nav.goBack();
          } catch (e) {
            toast(errorMessage(e, "Couldn't delete the portal."), "error");
          }
        },
      },
    ]);
  };

  if (id && !data && error) return <ErrorState message={error} onRetry={reload} />;
  if (id && !data) return <Loading />;

  return (
    <FormScroll>
      {portal ? (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {([["Visits", portal.visits], ["Found", portal.jobs_discovered], ["Applied", portal.applications], ["Callbacks", portal.callbacks], ["Interviews", portal.interviews]] as const).map(([l, v]) => (
              <View key={l} style={{ flex: 1, backgroundColor: C.surface2, borderRadius: 10, paddingVertical: 8, alignItems: "center", gap: 1 }}>
                <Text style={{ color: v ? C.text : C.faint, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{v}</Text>
                <Text style={{ color: C.muted, fontSize: 10 }} maxFontSizeMultiplier={1.1}>{l}</Text>
              </View>
            ))}
          </View>
          <Muted style={{ fontSize: 12 }}>
            {portal.last_visited ? `Last visit ${fmtDate(portal.last_visited, true)}` : "Not visited yet"}
            {portal.first_explored ? ` · exploring since ${fmtDate(portal.first_explored, true)}` : ""}
          </Muted>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {portal.url ? <Button title="Open portal" icon="job-link" variant="outline" small onPress={openPortal} style={{ flex: 1 }} /> : null}
            <Button title="Log a visit" icon="activity" variant="outline" small loading={visiting} onPress={logVisit} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : null}

      <SectionTitle>{id ? "Details" : "Add a portal"}</SectionTitle>
      {!id ? <Muted style={{ marginTop: -8 }}>Track any job board or company career page.</Muted> : null}
      <Field label="Name *" value={name} onChangeText={setName} placeholder="e.g. Razorpay Careers" error={fieldErrors.name?.[0]} autoFocus={!id} autoCapitalize="words" />
      <Field
        label="Website"
        value={url}
        onChangeText={setUrl}
        placeholder="https://"
        error={fieldErrors.url?.[0]}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      <View style={{ gap: 8 }}>
        <Muted>Category</Muted>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {CATEGORIES.map((c) => <Chip key={c} label={c} active={category === c} onPress={() => setCategory(c)} />)}
        </View>
        {fieldErrors.category?.[0] ? <Text style={{ color: C.danger, fontSize: 12 }}>{fieldErrors.category[0]}</Text> : null}
      </View>
      <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Good for backend roles; set alerts for SDE 2" multiline error={fieldErrors.notes?.[0]} />
      {formError ? <ErrorBox message={formError} /> : null}
      <Button title={id ? "Save changes" : "Add portal"} onPress={save} loading={saving} disabled={!name.trim()} />

      {portal ? (
        <>
          <SectionTitle>Saved login</SectionTitle>
          <Card style={{ gap: 14 }}>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
              <BrandIcon name="lock" size={16} color={C.muted} dot="transparent" />
              <Muted style={{ flex: 1, fontSize: 12 }}>
                Passwords are encrypted before they are stored and only shown to you. A password manager is still the safest place for them.
              </Muted>
            </View>
            <Field
              label="Login email"
              value={loginEmail}
              onChangeText={setLoginEmail}
              placeholder="you@example.com"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="off"
            />
            <Field label="Username (optional)" value={loginUsername} onChangeText={setLoginUsername} autoCapitalize="none" autoCorrect={false} autoComplete="off" />
            <View style={{ gap: 8 }}>
              <Field label="Sign-in method" value={signInMethod} onChangeText={setSignInMethod} placeholder="Email + password" />
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {SIGN_IN_METHODS.map((m) => <Chip key={m} label={m} active={signInMethod === m} onPress={() => setSignInMethod(m)} />)}
              </View>
            </View>
            <PasswordField
              label={portal.has_password ? "Password (leave blank to keep the saved one)" : "Password"}
              value={password}
              onChangeText={setPassword}
              autoComplete="off"
              editable={!clearPassword}
            />
            {portal.has_password ? (
              <>
                <Toggle value={clearPassword} onChange={setClearPassword} label="Clear saved password" sub="Removes the stored password when you save." />
                <View style={{ gap: 8 }}>
                  <Button
                    title={revealed !== null ? "Hide password" : "Reveal password"}
                    icon="eye"
                    variant="outline"
                    small
                    loading={revealing}
                    onPress={reveal}
                  />
                  {revealed !== null ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface2, borderRadius: 12, paddingLeft: 14, paddingRight: 6, paddingVertical: 6 }}>
                      <Text selectable style={{ color: C.text, fontSize: 15, flex: 1, fontVariant: ["tabular-nums"] }} numberOfLines={1}>{revealed}</Text>
                      <Button title="Copy" icon="copy" variant="ghost" small onPress={copy} />
                    </View>
                  ) : null}
                </View>
              </>
            ) : null}
            <Button title="Save login" icon="key" onPress={saveLogin} loading={savingLogin} />
          </Card>

          {!portal.is_preset ? (
            <Button title="Delete portal" icon="trash" variant="dangerOutline" onPress={remove} style={{ marginTop: 8 }} />
          ) : (
            <Muted style={{ fontSize: 12, textAlign: "center", marginTop: 8 }}>Suggested portals can't be deleted, but you can leave them unused.</Muted>
          )}
        </>
      ) : null}
    </FormScroll>
  );
}
