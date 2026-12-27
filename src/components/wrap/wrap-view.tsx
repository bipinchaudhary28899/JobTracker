"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Download, ImageDown, Loader2, Pause, Play, RotateCcw, Share2, Volume2, VolumeX, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { type Assets, drawWrap, H, W } from "@/components/wrap/wrap-video";
import { cn } from "@/lib/utils";
import { LENGTH, METRIC_LABEL, monthName, sceneAt, stillAt, TIMELINE, type WrapData, type WrapMetric } from "@/lib/wrap";

const MUSIC = "/wrap/music.m4a";
const LOGO = "/brand/jobtracker-logo-horizontal-tight.svg";
/** The frame shown before it plays: the finished title. */
const COVER = TIMELINE[1].start - 0.4;

/** What the browser can record, best first: MP4 plays everywhere, WebM is what older browsers have. */
const FORMATS = [
  { mime: "video/mp4;codecs=avc1.640028,mp4a.40.2", ext: "mp4" },
  { mime: "video/mp4", ext: "mp4" },
  { mime: "video/webm;codecs=vp9,opus", ext: "webm" },
  { mime: "video/webm", ext: "webm" },
];

type State = "idle" | "playing" | "paused" | "ended" | "saving";
type Sound = { ctx: AudioContext; gain: GainNode; music: AudioBuffer | null };

const LESS_MOTION = "(prefers-reduced-motion: reduce)";
const onMotionChange = (changed: () => void) => {
  const q = matchMedia(LESS_MOTION);
  q.addEventListener("change", changed);
  return () => q.removeEventListener("change", changed);
};

function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function WrapView({ data }: { data: WrapData }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const assets = useRef<Assets>({ font: "sans-serif", logo: null });
  const sound = useRef<Sound | null>(null);
  const source = useRef<AudioBufferSourceNode | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const clock = useRef({ from: 0, at: 0 }); // video time `at` was showing at audio time `from`
  const frame = useRef(0);
  const time = useRef(COVER);
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const [state, setState] = useState<State>("idle");
  const [muted, setMuted] = useState(false);
  const [starting, setStarting] = useState(false);
  /** The finished video, kept so saving or sharing it again needs no second recording. */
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
    if (recorder.current?.state === "recording") { recorder.current.onstop = null; recorder.current.stop(); }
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

  /** Plays from `at`. `extra` also gets the music (the recorder, which ignores mute). */
  function run(s: Sound, at: number, onEnd: () => void, extra?: AudioNode) {
    stopSound();
    const begin = s.ctx.currentTime + 0.06;
    if (s.music) {
      const src = s.ctx.createBufferSource();
      src.buffer = s.music;
      src.connect(s.gain);
      if (extra) src.connect(extra);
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

  const canShare = (file: File) => !!navigator.canShare?.({ files: [file] });

  /** Records one full play-through, so it takes as long as the video. */
  async function record(then: "save" | "share") {
    const format = typeof MediaRecorder === "undefined" ? undefined : FORMATS.find((f) => MediaRecorder.isTypeSupported(f.mime));
    if (!format || !canvas.current?.captureStream) return void toast.error("This browser can't save video. Save the picture instead, or open this page in Chrome.");
    setStarting(true);
    try {
      const s = await getSound();
      if (sound.current !== s) return;
      const speaker = s.ctx.createMediaStreamDestination();
      const stream = new MediaStream([...canvas.current.captureStream(30).getVideoTracks(), ...speaker.stream.getAudioTracks()]);
      const rec = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: 4_000_000, audioBitsPerSecond: 160_000 });
      const chunks: Blob[] = [];
      let finished = false;
      const end = (ok: boolean) => { finished = ok; if (rec.state !== "inactive") rec.stop(); };
      // A hidden tab stops drawing, which would leave a frozen video.
      const hidden = () => { if (document.hidden) { stopSound(); end(false); toast.error("Saving stopped because you left this tab. Keep it open for the 30 seconds."); } };
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onerror = () => { stopSound(); end(false); toast.error("The video couldn't be saved. Please try again."); };
      rec.onstop = () => {
        document.removeEventListener("visibilitychange", hidden);
        stream.getTracks().forEach((x) => x.stop());
        recorder.current = null;
        setState(finished ? "ended" : "paused");
        if (!finished) return;
        const file = new File(chunks, `${name}.${format.ext}`, { type: format.mime.split(";")[0] });
        setMade({ file, from: data });
        if (then === "save") { saveFile(file, file.name); toast.success("Your video is saved."); }
        // Browsers open the share menu only right after a tap, and the last one was 30 seconds ago.
        else if (canShare(file)) toast.success("Your video is ready. Tap Share now.");
        else saveInstead(file);
      };
      document.addEventListener("visibilitychange", hidden);
      recorder.current = rec;
      stopSound();
      await settle(0);
      if (sound.current !== s) return;
      rec.start(1000);
      run(s, 0, () => end(true), speaker);
      setState("saving");
    } catch {
      recorder.current = null;
      stopSound();
      setState("paused");
      toast.error("The video couldn't be saved. Please try again.");
    } finally {
      setStarting(false);
    }
  }
  function saveInstead(file: File) {
    saveFile(file, file.name);
    toast.info("This browser can't share videos, so yours was downloaded. Post it from there.");
  }
  async function share() {
    if (!video) return record("share");
    if (!canShare(video)) return saveInstead(video);
    try {
      await navigator.share({ files: [video], title: `My ${data.year} job hunt`, text: `My ${data.year} job hunt, wrapped up with JobTracker.` });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) saveInstead(video); // Closing the menu isn't a problem.
    }
  }
  function cancelSave() { stopSound(); recorder.current?.stop(); }

  function savePicture() {
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    drawWrap(c.getContext("2d")!, LENGTH, data, assets.current);
    c.toBlob((b) => (b ? saveFile(b, `${name}.png`) : toast.error("The picture couldn't be saved.")), "image/png");
  }

  const saving = state === "saving";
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
            <Button variant="outline" className="flex-1" onClick={cancelSave}><X /> Stop</Button>
          ) : (
            <>
              <Button className="flex-1" onClick={() => (video ? saveFile(video, video.name) : void record("save"))} disabled={starting}><Download /> Save video</Button>
              <Button className="flex-1" variant={video ? "default" : "outline"} onClick={() => void share()} disabled={starting}><Share2 /> {video ? "Share now" : "Share"}</Button>
            </>
          )}
        </div>
        <p className="mt-2 text-xs text-muted-foreground" role="status">
          {saving ? "Making your video while it plays. Keep this tab open for 30 seconds."
            : video ? "Your video is ready to save or share."
            : "The first time, saving or sharing plays the video once to make it, so it takes 30 seconds."}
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
