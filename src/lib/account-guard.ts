/**
 * Keeps a page from saving into someone else's account.
 *
 * Every tab of a browser shares one sign-in, so a page opened as one student can still be on screen
 * after another tab signs in as a second one. Its saves would then go to the second student, and a
 * form that sends a whole list (saved answers) would replace theirs.
 *
 * Each signed-in page says which account it was opened for (AccountGuard). Every request it makes that
 * can change something carries that account (watchRequests, installed by instrumentation-client.ts),
 * and the proxy refuses it when the browser is now signed in to a different one. The Android app sends the
 * same header for the account its screens are showing (mobile/src/api.ts), checked by `authed` in api.ts.
 */

/** Request header: the account the page was opened for. */
export const ACCOUNT_HEADER = "x-jt-account";
/** Response header on a refused request. */
export const REFUSED_HEADER = "x-jt-account-changed";
export const REFUSED_MESSAGE = "You're signed in to a different account now, so nothing was saved.";
/** `code` in the refusal's JSON: the Android app shows its own notice for it (mobile/src/auth.tsx). */
export const REFUSED_CODE = "account_changed";

const changesData = (method: string | undefined) => !/^(GET|HEAD|OPTIONS)$/i.test(method ?? "GET");

/** Server side: true when a request that changes data comes from a page opened for another account. */
export function fromAnotherAccount(method: string, openedFor: string | null, signedInAs: unknown) {
  return changesData(method) && Boolean(openedFor) && openedFor !== signedInAs;
}

// ---------------------------------------------------------------- browser

let openedFor: string | null = null;
const listeners = new Set<() => void>();

/** Called by the page on screen; returns the undo for when it goes away. */
export function pageOpenedFor(account: string) {
  openedFor = account;
  return () => {
    if (openedFor === account) openedFor = null;
  };
}

/** Runs `fn` when the server refuses a save because the account changed. */
export function onRefused(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

type Fetch = typeof fetch;

/** Wraps fetch: adds the account to same-site requests that change data, and reports refusals. */
export function watchRequests(original: Fetch, origin: string): Fetch {
  return async (input, init) => {
    const request = input instanceof Request ? input : null;
    const url = new URL(request ? request.url : String(input), origin);
    if (!openedFor || url.origin !== origin || !changesData(init?.method ?? request?.method)) return original(input, init);
    const headers = new Headers(init?.headers ?? request?.headers);
    headers.set(ACCOUNT_HEADER, openedFor);
    const res = await original(input, { ...init, headers });
    if (!res.headers.has(REFUSED_HEADER)) return res;
    for (const fn of listeners) fn();
    // A Server Function has no way to hand back this refusal: any answer here would replace the page
    // with the error screen, losing what was typed. Leave it waiting; the notice asks for a reload.
    return headers.has("next-action") ? new Promise<Response>(() => {}) : res;
  };
}
