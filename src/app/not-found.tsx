import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <p className="font-mono text-sm text-muted-foreground">404</p>
      <h1 className="mt-2 text-xl font-semibold tracking-tight">This page doesn&rsquo;t exist</h1>
      <p className="mt-2 text-sm text-muted-foreground">The link may be old or mistyped.</p>
      <Button className="mt-6" asChild><Link href="/">Go to dashboard</Link></Button>
    </main>
  );
}
