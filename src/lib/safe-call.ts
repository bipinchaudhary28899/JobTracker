// Client helper for calling server actions. Actions report validation problems as
// { ok: false, error }, but a dropped connection or a server crash throws instead, which would
// replace the page with the error screen. safe() turns those into the same { ok: false } shape
// so the caller's existing toast shows it and the form keeps what the user typed. The request may
// have reached the server before the connection dropped, so the message can't promise either way.

export const NETWORK_ERROR = "The connection dropped before the server replied, so this may or may not have saved. Check before trying again.";

type Failure = { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export async function safe<T>(call: Promise<T>): Promise<T | Failure> {
  try {
    return await call;
  } catch (err) {
    console.error(err);
    return { ok: false, error: NETWORK_ERROR };
  }
}
