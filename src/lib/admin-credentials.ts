// Rules for the admin panel's own username and password. Used by scripts/make-admin.ts, which sets them.

export const ADMIN_PASSWORD_MIN = 12;

/** What is wrong with a new panel login, or null when it's fine. */
export function adminLoginProblem(username: string, password: string): string | null {
  if (!/^[a-z0-9._@-]{3,60}$/.test(username)) return "Use 3 to 60 letters, numbers, dots, dashes or underscores for the username.";
  if (password.length < ADMIN_PASSWORD_MIN) return `Use at least ${ADMIN_PASSWORD_MIN} characters for the password.`;
  // bcrypt ignores everything after 72 bytes, so a longer one would be weaker than it looks.
  if (new TextEncoder().encode(password).length > 72) return "Use at most 72 characters for the password.";
  if (password.toLowerCase().includes(username)) return "Don't put the username in the password.";
  return null;
}
