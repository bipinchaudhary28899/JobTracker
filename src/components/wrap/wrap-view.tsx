"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Download, ImageDown, Loader2, Pause, Play, RotateCcw, Share2, Volume2, VolumeX, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CantMakeVideo, makeVideo } from "@/components/wrap/wrap-file";
import { type Assets, drawWrap, H, W } from "@/components/wrap/wrap-video";
import { cn } from "@/lib/utils";
import { LENGTH, METRIC_LABEL, monthName, sceneAt, stillAt, TIMELINE, type WrapData, type WrapMetric } from "@/lib/wrap";

const MUSIC = "/wrap/music.m4a";
const LOGO = "/brand/jobtracker-logo-horizontal-tight.svg";
/** The frame shown before it plays: the finished title. */
const COVER = TIMELINE[1].start - 0.4;

type State = "idle" | "playing" | "paused" | "ended" | "saving";
type Sound = { ctx: AudioContext; gain: GainNode; music: AudioBuffer | null };

const LESS_MOTION = "(prefers-reduced-motion: reduce)";
const onMotionChange = (changed: () => void) => {
  const q = matchMedia(LESS_MOTION);
  q.addEventListener("change", changed);
  return () => q.removeEventListener("change", changed);
};

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.append(a); // some phone browsers ignore a link that isn't on the page
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const canShare = (file: File) => !!navigator.canShare?.({ files: [file] });
/** iPhones and iPads (an iPad says it's a Mac). There only the share menu can put a file in Photos. */
const isApplePhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export function WrapView({ data }: { data: WrapData }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const assets = useRef<Assets>({ font: "sans-serif", logo: null });
  const sound = useRef<Sound | null>(null);
  const source = useRef<AudioBufferSourceNode | null>(null);
  const making = useRef<AbortController | null>(null);
  const clock = useRef({ from: 0, at: 0 }); // video time `at` was showing at audio time `from`
  const frame = useRef(0);
  const time = useRef(COVER);
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const [state, setState] = useState<State>("idle");
  const [muted, setMuted] = useState(false);
  const [starting, setStarting] = useState(false);
  const [progress, setProgress] = useState(0);
  /** The finished video, kept so saving or sharing it again takes no time. */
  const [made, setMade] = useState<{ file: File; from: WrapData } | null>(null);
  const video = made?.from === data ? made.file : null;
  // The device asks for less motion: each scene is a still picture, unless they choose to see it move.
  const lessMotion = useSyncExternalStore(onMotionChange, () => matchMedia(LESS_MOTION).matches, () => false);
  const [moveAnyway, setMoveAnyway] = useState(false);
  const still = useRef(false);
  const name = `jobtracker-wrap-${data.year}`;

  const paint = useCallback((t: number) => {
    time.current = t;
    const c = canvas.current?.getContext("2d");
    if (c) drawWrap(c, still.current ? stillAt(t) : t, data, assets.current);
    TIMELINE.forEach((s, i) => {
      const el = bars.current[i];
      if (el) el.style.transform = `scaleX(${Math.min(1, Math.max(0, (t - s.start) / s.length))})`;
    });
  }, [data]);

  useEffect(() => { still.current = lessMotion && !moveAnyway; }, [lessMotion, moveAnyway]);

  // The brand font and the logo, then the cover. The canvas needs the font loaded at the weights it draws.
  useEffect(() => {
    let gone = false;
    const font = getComputedStyle(document.documentElement).getPropertyValue("--font-inter-tight").trim() || "sans-serif";
    const logo = new Image();
    logo.src = LOGO;
    Promise.allSettled([logo.decode(), ...[700, 800, 900].map((w) => document.fonts.load(`${w} 100px ${font}`))]).then(([l]) => {
      if (gone) return;
      assets.current = { font, logo: l.status === "fulfilled" ? logo : null };
      if (time.current === COVER) paint(COVER);
      bars.current.forEach((el) => { if (el) el.style.transform = "scaleX(0)"; });
    });
    return () => { gone = true; };
  }, [paint]);

  const stopSound = () => {
    cancelAnimationFrame(frame.current);
    if (source.current) { source.current.onended = null; try { source.current.stop(); } catch {} source.current.disconnect(); }
    source.current = null;
  };

  useEffect(() => () => {
    stopSound();
    making.current?.abort();
    void sound.current?.ctx.close();
    sound.current = null;
  }, []);

  /** The music, loaded on the first press (browsers only allow sound after one). Without it the video plays silently. */
  async function getSound(): Promise<Sound> {
    if (!sound.current) {
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      gain.gain.value = muted ? 0 : 1;
      gain.connect(ctx.destination);
      sound.current = { ctx, gain, music: null };
    }
    const s = sound.current;
    await s.ctx.resume();
    if (!s.music) {
      try {
        const r = await fetch(MUSIC);
        if (!r.ok) throw new Error(String(r.status));
        s.music = await s.ctx.decodeAudioData(await r.arrayBuffer());
      } catch {
        toast.error("The music didn't load, so the video plays without it.");
      }
    }
    return s;
  }

  function run(s: Sound, at: number, onEnd: () => void) {
    stopSound();
    const begin = s.ctx.currentTime + 0.06;
    if (s.music) {
      const src = s.ctx.createBufferSource();
      src.buffer = s.music;
      src.connect(s.gain);
      src.start(begin, at);
      source.current = src;
    }
    clock.current = { from: begin, at };
    const tick = () => {
      const t = clock.current.at + Math.max(0, s.ctx.currentTime - clock.current.from);
      paint(Math.min(t, LENGTH));
      if (t >= LENGTH) { stopSound(); onEnd(); return; }
      frame.current = requestAnimationFrame(tick);
    };
    tick();
  }

  /** Shows the first frame and lets the browser settle, so the clock doesn't start during a slow first draw. */
  async function settle(at: number) {
    paint(at);
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  }

  async function play(at: number) {
    setStarting(true);
    try {
      const s = await getSound();
      stopSound();
      await settle(at);
      if (sound.current !== s) return; // left the page meanwhile
      run(s, at, () => setState("ended"));
      setState("playing");
    } catch {
      toast.error("This browser couldn't play the video.");
    } finally {
      setStarting(false);
    }
  }
  function pause() { stopSound(); setState("paused"); }
  function toggle() {
    if (starting || state === "saving") return;
    if (state === "playing") pause();
    else void play(state === "paused" ? time.current : 0);
  }
  /** Taps on the left and right edges move between scenes, like a story. */
  function jump(by: 1 | -1) {
    if (starting || state === "saving" || state === "idle") return;
    const i = sceneAt(time.current);
    // Going back from well inside a scene restarts it.
    const to = by < 0 && time.current - TIMELINE[i].start > 1 ? i : i + by;
    if (to >= TIMELINE.length) { stopSound(); paint(LENGTH); setState("ended"); return; }
    const at = TIMELINE[Math.max(0, to)].start;
    if (state === "paused") paint(at + 0.001); else void play(at);
  }
  function toggleMute() {
    setMuted(!muted);
    if (sound.current) sound.current.gain.gain.value = muted ? 1 : 0;
  }

  /** Opens the phone's share menu. Only the file: with text next to it, some apps send the text alone. */
  async function openShare(file: File) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // They closed the menu.
      download(file);
      toast.info("Sharing didn't open, so the file was downloaded instead. Share it from there.");
    }
  }
  async function keep(file: File) {
    if (isApplePhone() && canShare(file)) return openShare(file);
    download(file);
    toast.success("Saved to your downloads.");
  }
  async function share(file: File) {
    if (canShare(file)) return openShare(file);
    download(file);
    toast.info("This browser can't share videos, so yours was downloaded. Share it from there.");
  }

  /** Makes the video file. Phones then need a new tap: they only save or share right after one. */
  async function make() {
    stopSound();
    paint(COVER);
    const stop = new AbortController();
    making.current = stop;
    setProgress(0);
    setState("saving");
    try {
      const r = await fetch(MUSIC, { signal: stop.signal });
      if (!r.ok) throw new Error(`music ${r.status}`);
      const blob = await makeVideo({
        data, assets: assets.current, music: await r.arrayBuffer(), still: still.current, signal: stop.signal,
        onProgress: (done) => setProgress(Math.round(done * 100)),
      });
      const file = new File([blob], `${name}.mp4`, { type: "video/mp4" });
      setMade({ file, from: data });
      if (!isApplePhone() && !/Android/.test(navigator.userAgent)) await keep(file); // a computer saves without another tap
    } catch (e) {
      if (stop.signal.aborted) return;
      toast.error(e instanceof CantMakeVideo
        ? "This browser can't make videos. Open this page in Chrome or Safari, or save the picture instead."
        : "The video couldn't be made. Please try again.");
    } finally {
      if (making.current === stop) { making.current = null; setState("idle"); }
    }
  }

  function savePicture() {
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    drawWrap(c.getContext("2d")!, LENGTH, data, assets.current);
    c.toBlob((b) => (b ? void keep(new File([b], `${name}.png`, { type: "image/png" })) : toast.error("The picture couldn't be saved.")), "image/png");
  }

  const saving = state === "saving";
  const applePhone = !!video && isApplePhone();
  const waiting = state === "idle" || state === "ended" || state === "paused";
  return (
    <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[minmax(0,400px)_1fr] lg:items-start">
      <div className="mx-auto w-full max-w-[min(400px,calc((100dvh-9rem)*9/16))]">
        <div className="relative aspect-[9/16] overflow-hidden rounded-2xl bg-black shadow-xl">
          <canvas ref={canvas} width={W} height={H} className="size-full" role="img" aria-label={`Your ${data.year} job search as a 30-second video. The same numbers are listed on this page.`} />
          <div className="pointer-events-none absolute inset-x-3 top-3 flex gap-1" aria-hidden>
            {TIMELINE.map((s, i) => (
              <span key={i} className="h-1 overflow-hidden rounded-full bg-black/30 ring-1 ring-white/20" style={{ flex: s.length }}>
                <span ref={(el) => { bars.current[i] = el; }} className="block size-full origin-left scale-x-0 bg-white" />
              </span>
            ))}
          </div>
          <button type="button" className="absolute inset-0 grid place-items-center" onClick={toggle} disabled={saving} aria-label={state === "playing" ? "Pause" : state === "ended" ? "Play again" : "Play"}>
            {(waiting || starting) && (
              <span className="grid size-20 place-items-center rounded-full bg-black/75 text-white shadow-lg">
                {starting ? <Loader2 className="size-8 animate-spin" /> : state === "ended" ? <RotateCcw className="size-8" /> : <Play className="ml-1 size-8 fill-current" />}
              </span>
            )}
            {saving && <span className="rounded-full bg-black/80 px-5 py-3 text-lg font-semibold text-white tabular-nums">Making it, {progress}%</span>}
          </button>
          {!saving && state !== "idle" && (
            <>
              <button type="button" className="absolute inset-y-0 left-0 w-1/4" onClick={() => jump(-1)} aria-label="Previous scene" />
              <button type="button" className="absolute inset-y-0 right-0 w-1/4" onClick={() => jump(1)} aria-label="Next scene" />
            </>
          )}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={toggle} disabled={saving || starting} aria-label={state === "playing" ? "Pause" : "Play"}>
            {state === "playing" ? <Pause /> : state === "ended" ? <RotateCcw /> : <Play />}
          </Button>
          <Button variant="outline" size="icon" onClick={toggleMute} aria-label={muted ? "Turn sound on" : "Turn sound off"} aria-pressed={muted}>
            {muted ? <VolumeX /> : <Volume2 />}
          </Button>
          <Button variant="outline" className="ml-auto" onClick={savePicture} disabled={saving}><ImageDown /> Save picture</Button>
        </div>
        <div className="mt-2 flex gap-2">
          {saving ? (
            <Button variant="outline" className="flex-1" onClick={() => making.current?.abort()}><X /> Stop</Button>
          ) : video ? (
            <>
              <Button className="flex-1" onClick={() => void keep(video)}><Download /> Save video</Button>
              <Button className="flex-1" onClick={() => void share(video)}><Share2 /> Share video</Button>
            </>
          ) : (
            <Button className="flex-1" onClick={() => void make()} disabled={starting}><Download /> Get the video to save or share</Button>
          )}
        </div>
        <p className="mt-2 text-xs text-muted-foreground" role="status">
          {saving ? "Making your video. Keep this page open."
            : video ? (applePhone ? "Your video is ready. To keep it in Photos, tap Save video and choose Save Video in the menu." : "Your video is ready.")
            : "Your phone or computer makes the video, which can take up to a minute."}
        </p>
        {lessMotion && (
          <p className="mt-2 text-xs text-muted-foreground">
            Your device asks for less motion, so the scenes {moveAnyway ? "would normally be" : "are"} still.{" "}
            <button type="button" className="underline underline-offset-4" onClick={() => { setMoveAnyway(!moveAnyway); setMade(null); }} disabled={saving}>
              {moveAnyway ? "Keep them still" : "Show the animations"}
            </button>
          </p>
        )}
      </div>
      <Numbers data={data} />
    </div>
  );
}

/** The same numbers as text, with the place on each one. */
function Numbers({ data }: { data: WrapData }) {
  const n = (x: number) => x.toLocaleString("en-IN");
  const best = Math.max(...data.months);
  const people = data.standings[0]?.people;
  const more = [
    ["Biggest month", `${monthName(data.months.indexOf(best))} (${n(best)})`],
    ["Best day", `${data.bestDayOn} (${n(data.numbers.best_day)})`],
    ["Shortlists", n(data.shortlists)],
    ["Rounds cleared", n(data.roundsCleared)],
    ["Offers", n(data.offers)],
  ];
  return (
    <div className="min-w-0 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Your {data.year} wrap</h1>
        <p className="mt-1 text-sm text-muted-foreground">Your year in 30 seconds, up to today. It&rsquo;s here until 31 December.</p>
      </div>
      <section className="surface rounded-xl border border-border p-5">
        <h2 className="font-semibold">Your numbers</h2>
        <table className="mt-3 w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b border-border">
              <th className="py-2 font-medium"><span className="sr-only">Number</span></th>
              <th className="py-2 text-right font-medium">You</th>
              {people && <th className="py-2 pl-3 text-right font-medium">Your place</th>}
              {people && <th className="py-2 pl-3 text-right font-medium">Top</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {(Object.keys(METRIC_LABEL) as WrapMetric[]).map((k) => {
              const s = data.standings.find((x) => x.metric === k);
              return (
                <tr key={k}>
                  <td className="py-2.5">{METRIC_LABEL[k]}</td>
                  <td className="py-2.5 text-right font-semibold tabular-nums">{n(data.numbers[k])}</td>
                  {people && <td className="py-2.5 pl-3 text-right whitespace-nowrap tabular-nums text-muted-foreground">{s ? `${n(s.place)} of ${n(s.people)}` : "-"}</td>}
                  {people && <td className={cn("py-2.5 pl-3 text-right tabular-nums", s && s.top <= 10 ? "font-semibold text-primary" : "text-muted-foreground")}>{s && s.top <= 50 ? `${s.top}%` : "-"}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-muted-foreground">
          {people
            ? `Compared with everyone on JobTracker who sent an application in ${data.year}. Only you see your place, unless you share the video. Nobody sees anyone else's numbers.`
            : `Places appear once at least 5 people on JobTracker have sent an application in ${data.year}.`}
        </p>
      </section>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {more.map(([label, value]) => (
          <div key={label} className="surface rounded-xl border border-border p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
