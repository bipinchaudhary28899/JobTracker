"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { anotherQuote, HELLOS, QUOTES, SWAP_MS } from "@/lib/greetings";

/** About the longest hello, so the line keeps room for it. */
const LONGEST = HELLOS.find(([, lang]) => lang === "ja")!;

/** "Hello Priya, ready for today's square?", with hello in one language after another. Stays "Hello" with reduced motion. */
function HelloLine({ rest }: { rest: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => { if (!document.hidden) setI((n) => (n + 1) % HELLOS.length); }, SWAP_MS);
    return () => clearInterval(t);
  }, []);
  const [word, lang] = HELLOS[i];
  return (
    <h1 className="grid text-2xl font-semibold tracking-tight">
      <span className="sr-only">Hello {rest}</span>
      <span aria-hidden className="col-start-1 row-start-1">
        <span key={lang} lang={lang} className="inline-block text-primary motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300">{word}</span> {rest}
      </span>
      {/* Never seen: when the longest hello needs a second line, every hello gets that height, so the page below stays still. */}
      <span aria-hidden className="invisible col-start-1 row-start-1"><span lang={LONGEST[1]} className="inline-block">{LONGEST[0]}</span> {rest}</span>
    </h1>
  );
}

/** The top of the dashboard: hello, the day's nudge, and a quote. `first` is picked at random on the server for each visit. */
export function Greeting({ name, nudge, first }: { name: string; nudge: string; first: number }) {
  const [q, setQ] = useState(first);
  return (
    <div className="min-w-0">
      <HelloLine rest={`${name}, ${nudge}`} />
      <figure className="mt-2 flex items-start gap-1.5 text-sm text-muted-foreground">
        <div key={q} aria-live="polite" className="min-w-0 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500">
          <blockquote className="inline">“{QUOTES[q].text}”</blockquote>
          <figcaption className="inline text-xs"> {QUOTES[q].by}</figcaption>
        </div>
        <button type="button" onClick={() => setQ(anotherQuote(q))} aria-label="Show another quote" title="Another quote"
          className="-my-1 grid size-7 shrink-0 place-items-center rounded-md transition-colors hover:bg-accent hover:text-foreground">
          <RefreshCw aria-hidden className="size-3.5" />
        </button>
      </figure>
    </div>
  );
}
