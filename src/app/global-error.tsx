"use client";

import "./globals.css";
import { ErrorView } from "@/components/error-view";

// Last resort: the root layout itself failed, so this renders its own <html> and <body>.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-dvh bg-background text-foreground antialiased">
        <ErrorView error={error} retry={retry} />
      </body>
    </html>
  );
}
