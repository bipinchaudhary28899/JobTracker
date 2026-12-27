// The year wrap (a 30-second video, 25 to 31 December) opens in the phone's browser, where saving and sharing
// the video work. The server gives a link that shows only this person's wrap for a few minutes.
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Linking } from "react-native";
import { api, errorMessage, getServerUrl } from "../api";
import { C } from "../theme";
import { wrapYear } from "../wrap";
import { Text } from "./Typography";
import { Button, Card, Muted, useToast } from "./ui";

export function useOpenWrap() {
  const toast = useToast();
  const [opening, setOpening] = useState(false);
  const open = async () => {
    if (opening) return;
    setOpening(true);
    try {
      const { path } = await api<{ path: string }>("/wrap", { method: "POST" });
      const url = `${getServerUrl()}${path}`;
      await WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url));
    } catch (e) {
      toast(errorMessage(e, "Couldn't open your wrap. Check your connection and try again."), "error");
    } finally {
      setOpening(false);
    }
  };
  return { open, opening };
}

/** The notice on Home. Nothing outside the last week of December. */
export function WrapCard({ today }: { today: string }) {
  const { open, opening } = useOpenWrap();
  const year = wrapYear(today);
  if (!year) return null;
  return (
    <Card style={{ gap: 8, borderColor: C.primary + "55" }}>
      <Text style={{ color: C.text, fontWeight: "700", fontSize: 15 }}>Your {year} Wrap is here</Text>
      <Muted style={{ fontSize: 13 }}>Your job hunt this year in a 30-second video, with music. Save it or share it until 31 December.</Muted>
      <Button title="Watch" small icon="trophy" loading={opening} onPress={() => void open()} style={{ alignSelf: "flex-start" }} />
    </Card>
  );
}
