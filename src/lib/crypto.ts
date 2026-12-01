import "server-only";
import { decryptWith, encryptWith } from "./crypto-core";

// Portal passwords are encrypted in the app with AES-256-GCM before they are
// stored. The key lives only in the server environment, never in the database.
// `aad` binds a ciphertext to one portal row so it can't be moved to another.

export const encryptSecret = (plain: string, aad: string) => encryptWith(process.env.CREDENTIALS_KEY, plain, aad);
export const decryptSecret = (payload: string, aad: string) => decryptWith(process.env.CREDENTIALS_KEY, payload, aad);
