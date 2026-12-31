// Tells people when a newer Android app is out. The app is installed from a file, not the Play Store,
// so nothing else would. The server knows the newest version (GET /app-version).
import { useFocusEffect } from "@react-navigation/native";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { AppState, Linking, Platform, View } from "react-native";
import { api } from "../api";
import { C } from "../theme";
import { Text } from "./Typography";
import { Button, Card, Muted, useToast } from "./ui";

type AppUpdate = { version: string; url: string };

const INSTALLED = Constants.expoConfig?.version ?? "1.0.0";
const CHECK_EVERY = 60 * 60_000;
const LATER_FOR = 7 * 24 * 60 * 60_000;
const LATER_KEY = "jt_update_later";

/** Is version `a` newer than `b`? Compares number by number, so "1.10.0" is newer than "1.9.2". */
function isNewer(a: string, b: string) {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0);
    if (diff !== 0) return diff > 0; // An unreadable number is never newer.
  }
  return false;
}

let known: AppUpdate | null = null;
let checkedAt = 0;

/** The newer version, if there is one. Asks the server at most once an hour; no answer means no notice. */
async function findUpdate() {
  if (Platform.OS !== "android" || Date.now() - checkedAt < CHECK_EVERY) return known;
  checkedAt = Date.now();
  try {
    const { android } = await api<{ android?: AppUpdate | null }>("/app-version");
    if (android) known = isNewer(android.version, INSTALLED) && android.url.startsWith("https://") ? android : null;
  } catch {
    checkedAt = 0; // Offline, or a server without this check: ask again next time.
  }
  return known;
}

function useAppUpdate() {
  const [update, setUpdate] = useState(known);
  useFocusEffect(useCallback(() => {
    let left = false;
    const check = () => { findUpdate().then((u) => { if (!left) setUpdate(u); }); };
    check();
    // The app can stay open for days: look again when it comes back to the front.
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") check(); });
    return () => { left = true; sub.remove(); };
  }, []));
  return update;
}

/** Downloads in the browser, which then offers to install the file over this version. */
function useOpenUpdate() {
  const toast = useToast();
  return (url: string) =>
    WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url).catch(() => toast("Couldn't open the browser.", "error")));
}

/** What "Later" was pressed on, saved as "1.8.0 1767200000000". Older apps saved only the time, which hides nothing now. */
const readLater = () => {
  try {
    const [version, until] = (SecureStore.getItem(LATER_KEY) ?? "").split(" ");
    return { version, until: Number(until) || 0 };
  } catch { return { version: "", until: 0 }; }
};

/** The notice on Home. "Later" hides that version for a week, and a newer one shows again; the link under the version number stays. */
export function UpdateCard() {
  const update = useAppUpdate();
  const open = useOpenUpdate();
  const [hidden, setHidden] = useState(readLater);
  if (!update || (hidden.version === update.version && Date.now() < hidden.until)) return null;

  const later = () => {
    const until = Date.now() + LATER_FOR;
    setHidden({ version: update.version, until });
    try { SecureStore.setItem(LATER_KEY, `${update.version} ${until}`); } catch {}
  };

  return (
    <Card style={{ gap: 8, borderColor: C.primary + "55" }}>
      <Text style={{ color: C.text, fontWeight: "700", fontSize: 15 }}>JobTracker {update.version} is available</Text>
      <Muted style={{ fontSize: 13 }}>You have {INSTALLED}. The new version downloads in your browser: open the file to install it. You stay signed in.</Muted>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button title="Update" small onPress={() => open(update.url)} />
        <Button title="Later" small variant="ghost" onPress={later} />
      </View>
    </Card>
  );
}

/** "Update to 1.8.0", under the version number on More and Profile. */
export function UpdateLink() {
  const update = useAppUpdate();
  const open = useOpenUpdate();
  if (!update) return null;
  return <Button title={`Update to ${update.version}`} icon="download" variant="outline" small style={{ marginTop: 8 }} onPress={() => open(update.url)} />;
}
