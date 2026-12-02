"use client";

import { ErrorView } from "@/components/error-view";

// Errors inside the signed-in app: shown within the app shell, so navigation still works.
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorView error={error} retry={retry} />;
}
