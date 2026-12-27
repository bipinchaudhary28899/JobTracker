import "server-only";
import { jwtVerify, SignJWT } from "jose";

// The Android app opens the wrap in the phone's browser, where saving and sharing a video work, but where the
// student may not be signed in. So the app asks for a link (/w/<token>) that shows their wrap and nothing else.
// It isn't a sign-in: it has a key and a claim of its own, so no session check accepts it, and it soon ends.

const MINUTES = 15;

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return new TextEncoder().encode(`wrap-link:${secret}`);
}

export const wrapLinkToken = (userId: string) =>
  new SignJWT({ wrapFor: userId }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${MINUTES}m`).sign(key());

/** Whose wrap the link shows, or null if it's wrong or has ended. */
export async function readWrapLink(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return typeof payload.wrapFor === "string" ? payload.wrapFor : null;
  } catch {
    return null;
  }
}
