// Client helper for calling server actions. Actions report validation problems as
// { ok: false, error }, but a dropped connection or a server crash throws instead, which would
// replace the page with the error screen. safe() turns those into the same { ok: false } shape
// so the caller's existing toast shows it and the form keeps what the user typed.

export const NETWORK_ERROR = "Couldn't reach the server. Check your connection and try again; nothing was saved.";

type Failure = { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export async function safe<T>(call: Promise<T>): Promise<T | Failure> {
  try {
    return await call;
  } catch (err) {
    console.error(err);
    return { ok: false, error: NETWORK_ERROR };
  }
}
