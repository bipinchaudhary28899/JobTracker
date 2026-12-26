import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Alert } from "react-native";
import {
  api, ApiError, clearToken, loadServerUrl, loadToken, saveToken, setAccountChangedHandler, setConsentRequiredHandler, setScreensAccount,
  setUnauthorizedHandler, type Me,
} from "./api";
import { cancelAllReminders } from "./reminders";

type SignUpBody = { name: string; email: string; password: string; confirmPassword: string; track: string; consent: boolean };

type AuthCtx = {
  ready: boolean;
  me: Me | null;
  /** Shown on the sign-in screen after an expired session or account deletion. */
  notice: string | null;
  /** Signed in on this device, but the server can't be reached right now. */
  offline: boolean;
  retry: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (body: SignUpBody) => Promise<void>;
  signOut: () => Promise<void>;
  /** `confirm` is the registered email, typed by the user (Google accounts have no password). */
  deleteAccount: (confirm: string) => Promise<void>;
  /** "I agree" on the privacy screen. */
  acceptPrivacy: () => Promise<void>;
  refreshMe: () => Promise<void>;
};

const Ctx = createContext<AuthCtx | null>(null);
export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth outside provider");
  return c;
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  const refreshMe = useCallback(async () => {
    setMe(await api<Me>("/me"));
  }, []);

  // Everything on screen belongs to this account (see setScreensAccount).
  const account = me?.user.id ?? null;
  useEffect(() => setScreensAccount(account), [account]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setMe(null);
      setNotice("Your session ended. Sign in again.");
      cancelAllReminders();
    });
    // A newer privacy notice: reload /me so the app shows its privacy screen.
    setConsentRequiredHandler(() => {
      refreshMe().catch(() => {});
    });
    // Same rule and words as the website's AccountGuard. Loading /me swaps the screens to the signed-in account.
    setAccountChangedHandler(() => {
      Alert.alert("You're signed in to another account", "What was on screen belongs to a different account, so nothing was saved.", [
        { text: "Continue", onPress: () => { refreshMe().catch(() => {}); } },
      ]);
    });
    (async () => {
      try {
        await loadServerUrl();
        if (await loadToken()) await refreshMe();
      } catch (e) {
        // A rejected token is cleared by `api` itself; anything else means we couldn't connect.
        if (!(e instanceof ApiError && e.status === 401)) setOffline(true);
      } finally {
        setReady(true);
      }
    })();
  }, [refreshMe]);

  const retry = async () => {
    try {
      await refreshMe();
      setOffline(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setOffline(false);
      else throw e;
    }
  };

  const signIn = async (email: string, password: string) => {
    const r = await api<{ token: string }>("/auth/login", { method: "POST", body: { email, password } });
    await saveToken(r.token);
    await refreshMe();
    setNotice(null);
  };
  const signUp = async (body: SignUpBody) => {
    const r = await api<{ token: string }>("/auth/signup", { method: "POST", body });
    await saveToken(r.token);
    await refreshMe();
    setNotice(null);
  };
  const signOut = async () => {
    await cancelAllReminders();
    await clearToken();
    setMe(null);
    setOffline(false);
  };
  const acceptPrivacy = async () => {
    await api("/me/consent", { method: "POST", body: { agree: true } });
    await refreshMe();
  };
  const deleteAccount = async (confirm: string) => {
    await api("/me", { method: "DELETE", body: { confirm: confirm.trim() } });
    await cancelAllReminders();
    await clearToken();
    setMe(null);
    setNotice("Your account and all of its data were deleted.");
  };

  return (
    <Ctx.Provider value={{ ready, me, notice, offline, retry, signIn, signUp, signOut, deleteAccount, acceptPrivacy, refreshMe }}>
      {children}
    </Ctx.Provider>
  );
}
