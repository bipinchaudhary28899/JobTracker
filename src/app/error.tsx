"use client";

import { ErrorView } from "@/components/error-view";

// Errors on pages outside the app shell (sign-in, privacy notice, consent, OAuth approval).
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="min-h-dvh">
      <ErrorView error={error} retry={retry} />
    </main>
  );
}
