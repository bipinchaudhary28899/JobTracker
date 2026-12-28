// Makes the year wrap's video file: every frame is drawn and encoded one after another, as fast as the device can,
// and the music is copied in as it is. Recording the page while it plays doesn't work for this: browsers write a
// recording in one-second pieces with no length, and phone apps then show or send only the first second.
import type { Quality } from "mediabunny";
import { type Assets, drawWrap, H, W } from "@/components/wrap/wrap-video";
import { LENGTH, stillAt, type WrapData } from "@/lib/wrap";

const FPS = 30;
const FRAMES = Math.round(LENGTH * FPS);
/** Full size first; some phones can only encode the smaller one. Under 16 MB, the most some apps take. */
const SIZES = [{ width: W, height: H, bitrate: 3_500_000 }, { width: 720, height: 1280, bitrate: 2_500_000 }];

/** Kinds of H.264. Baseline first: many Android phones make nothing else, and Safari can accept High and then hang. */
const PROFILES = ["avc1.42e028", "avc1.4d0028", "avc1.640028"];
/** Seconds without a new frame before giving up on an encoder. */
const STALLED = 10;

/** This browser has no video encoder (or none for MP4). */
export class CantMakeVideo extends Error {}

type Options = {
  data: WrapData;
  assets: Assets;
  /** The .m4a file. Without it the video has no sound. */
  music: ArrayBuffer | null;
  /** Each scene as a still picture, for people who ask for less motion. */
  still: boolean;
  signal: AbortSignal;
  /** From 0 to 1. */
  onProgress: (done: number) => void;
};

/** An ordinary MP4 (H.264 and AAC, with its length at the start), which phones, WhatsApp and Instagram all read. */
export async function makeVideo(o: Options): Promise<Blob> {
  const { canEncodeVideo, Quality } = await import("mediabunny"); // only for people who save or share
  let failed: unknown = null;
  for (const { width, height, bitrate } of SIZES) {
    for (const fullCodecString of PROFILES) {
      const quality = new Quality({ bitrate });
      if (!(await canEncodeVideo("avc", { width, height, quality, fullCodecString }))) continue;
      try {
        return await watched(o, (signal, onProgress) => encode({ ...o, signal, onProgress }, { width, height, quality, fullCodecString }));
      } catch (e) {
        if (o.signal.aborted) throw e;
        failed = e; // The encoder said yes, then failed or hung.
      }
    }
  }
  throw failed ?? new CantMakeVideo();
}

/** Runs the work, but ends it at once if the person stops it, or if it hangs: an encoder can go quiet without an error. */
async function watched(o: Options, work: (signal: AbortSignal, onProgress: Options["onProgress"]) => Promise<Blob>) {
  const halt = new AbortController();
  const { signal } = halt;
  const stop = () => halt.abort(o.signal.reason); // AbortSignal.any() would do this, but older phones don't have it
  o.signal.addEventListener("abort", stop);
  let quiet = 0; // Counted in ticks, not clock time: a phone pauses both the ticks and the encoder in the background.
  const tick = setInterval(() => { if (++quiet >= STALLED) halt.abort(new Error("The encoder hung")); }, 1000);
  const ended = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
  try {
    o.signal.throwIfAborted();
    return await Promise.race([work(signal, (done) => { quiet = 0; o.onProgress(done); }), ended]);
  } finally {
    clearInterval(tick);
    o.signal.removeEventListener("abort", stop);
    halt.abort();
  }
}

async function encode({ data, assets, music, still, signal, onProgress }: Options, size: { width: number; height: number; quality: Quality; fullCodecString: string }) {
  const { ALL_FORMATS, BufferSource, BufferTarget, CanvasSource, EncodedAudioPacketSource, EncodedPacketSink, Input, Mp4OutputFormat, Output } = await import("mediabunny");
  const full = document.createElement("canvas");
  full.width = W; full.height = H;
  const draw = full.getContext("2d", { alpha: false })!;
  const small = size.width === W ? null : document.createElement("canvas");
  if (small) { small.width = size.width; small.height = size.height; }
  const shrink = small?.getContext("2d", { alpha: false });

  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const picture = new CanvasSource(small ?? full, { codec: "avc", quality: size.quality, fullCodecString: size.fullCodecString, keyFrameInterval: 2 });
  output.addVideoTrack(picture, { frameRate: FPS });

  const input = music && new Input({ source: new BufferSource(music), formats: ALL_FORMATS });
  try {
    const track = await input?.getPrimaryAudioTrack();
    const sound = track ? new EncodedAudioPacketSource("aac") : null;
    if (sound) output.addAudioTrack(sound);
    await output.start();

    if (track && sound) {
      const decoderConfig = (await track.getDecoderConfig()) ?? undefined;
      for await (const packet of new EncodedPacketSink(track).packets()) {
        if (packet.timestamp < 0) continue; // The encoder's run-in, before the music begins.
        if (packet.timestamp >= LENGTH) break;
        await sound.add(packet, { decoderConfig });
      }
      sound.close();
    }

    for (let i = 0; i < FRAMES; i++) {
      signal.throwIfAborted();
      const t = i / FPS;
      drawWrap(draw, still ? stillAt(t) : t, data, assets);
      if (small) shrink!.drawImage(full, 0, 0, small.width, small.height);
      await picture.add(t, 1 / FPS); // waits while the encoder is busy
      if (i % 6 === 0) {
        onProgress(i / FRAMES);
        await new Promise((r) => setTimeout(r)); // lets the page draw and answer taps
      }
    }
    picture.close();
    await output.finalize();
    return new Blob([target.buffer!], { type: "video/mp4" });
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  } finally {
    input?.dispose();
  }
}
