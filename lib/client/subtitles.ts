"use client";

import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import { cueAt, wrapSubtitle, type Cue } from "../subtitles";

const KEY = "koma.subtitles";
const CHANGED = "koma:subtitles";
const LABEL = "Subtitles";

const subscribe = (listener: () => void) => {
  window.addEventListener(CHANGED, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHANGED, listener);
    window.removeEventListener("storage", listener);
  };
};

function saved() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // Private session
  }
}

/**
 * Whether subtitles are shown. The choice is kept in this browser and shared by every
 * player. Until the user chooses, `fallback` decides: on for films voiced in another language.
 */
export function useSubtitleChoice(fallback = false) {
  const choice = useSyncExternalStore(subscribe, saved, () => null);
  const on = choice === null ? fallback : choice === "1";
  const set = (next: boolean) => {
    try {
      localStorage.setItem(KEY, next ? "1" : "0");
    } catch {
      /* Private session: the choice lasts until reload. */
    }
    window.dispatchEvent(new Event(CHANGED));
  };
  return [on, set] as const;
}

/**
 * True while the film fills the screen. There only the video element is visible, so the
 * page cannot draw over it and the browser has to draw the subtitles and controls itself.
 */
function useFullscreen(video: RefObject<HTMLVideoElement | null>, url: string | undefined) {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const el = video.current;
    if (!el || !url) return;
    const check = () => setFull(document.fullscreenElement === el);
    const begin = () => setFull(true); // iPhone: the film opens in the system player
    const end = () => setFull(false);
    document.addEventListener("fullscreenchange", check);
    el.addEventListener("webkitbeginfullscreen", begin);
    el.addEventListener("webkitendfullscreen", end);
    return () => {
      document.removeEventListener("fullscreenchange", check);
      el.removeEventListener("webkitbeginfullscreen", begin);
      el.removeEventListener("webkitendfullscreen", end);
    };
  }, [video, url]);
  return full;
}

/**
 * The subtitle to show over the film right now, or nothing. The cues live on the video as
 * a native text track, which keeps time exactly, but the page draws the line itself (see
 * `.subtitle`): a browser lifts its own subtitles above its control bar and leaves that
 * line up there after the bar is gone. In fullscreen the browser draws them, since the
 * page cannot. `url` is the film: a new film gets a new video element. The browser's
 * captions menu can also switch the track, which is reported to `onChange`.
 */
export function useSubtitles(
  video: RefObject<HTMLVideoElement | null>,
  cues: Cue[] | undefined,
  on: boolean,
  url: string | undefined,
  onChange?: (on: boolean) => void,
) {
  const full = useFullscreen(video, url);
  const [line, setLine] = useState<{ url?: string; text?: string }>({});
  useEffect(() => {
    const el = video.current;
    if (!el || !url || !cues?.length || typeof VTTCue === "undefined") return;
    const track =
      Array.from(el.textTracks).find((t) => t.label === LABEL) ?? el.addTextTrack("subtitles", LABEL, "en");
    track.mode = "hidden"; // A disabled track has no cue list to edit.
    for (const old of Array.from(track.cues ?? [])) track.removeCue(old);
    cues.forEach((cue, index) => {
      // Cue text is parsed as markup, so a line with < or & must be escaped.
      const added = new VTTCue(cue.from, cue.to, cue.text.replace(/&/g, "&amp;").replace(/</g, "&lt;"));
      added.id = String(index);
      track.addCue(added);
    });
    const native = on && full;
    track.mode = native ? "showing" : "hidden";
    const current = () => {
      const active = track.activeCues?.[0];
      setLine({ url, text: active ? cues[Number(active.id)]?.text : undefined });
    };
    const changed = () => {
      const mode = track.mode;
      if (full) {
        if ((mode === "showing") !== on) onChange?.(mode === "showing");
        return;
      }
      if (mode === "hidden") return;
      // Chosen in the browser's own menu: "showing" asks for subtitles, "disabled" turns them off.
      track.mode = "hidden";
      if ((mode === "showing") !== on) onChange?.(mode === "showing");
    };
    track.addEventListener("cuechange", current);
    el.addEventListener("seeked", current);
    el.textTracks.addEventListener("change", changed);
    return () => {
      track.removeEventListener("cuechange", current);
      el.removeEventListener("seeked", current);
      el.textTracks.removeEventListener("change", changed);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onChange is a fresh function each render
  }, [video, cues, on, url, full]);
  return on && !full && line.url === url ? line.text : undefined;
}

/** How long the control bar stays after the pointer last moved over the film. */
const IDLE = 2600;
/** The height of the browser's control bar, where a resting pointer keeps it open. */
const BAR = 72;

/**
 * Whether the film shows its control bar. The page decides instead of the browser so it
 * knows when the bar is there, and can lift the subtitle clear of it only for that long.
 * The bar shows while the film is paused or over, while the pointer moves over it or rests
 * on the bar, with keyboard focus, and in fullscreen. A film started from a button plays clean.
 */
export function usePlayerControls(video: RefObject<HTMLVideoElement | null>, url: string | undefined) {
  const full = useFullscreen(video, url);
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    const el = video.current;
    if (!el || !url) return;
    let timer = 0;
    let moved = -Infinity;
    let resting = false;
    const settle = () => {
      window.clearTimeout(timer);
      if (el.paused || el.ended || resting || el.matches(":focus-visible")) return setAwake(true);
      const left = moved + IDLE - performance.now();
      setAwake(left > 0);
      if (left > 0) timer = window.setTimeout(settle, left);
    };
    const move = (event: PointerEvent) => {
      moved = performance.now();
      resting = event.pointerType === "mouse" && event.clientY > el.getBoundingClientRect().bottom - BAR;
      settle();
    };
    const leave = () => {
      moved = -Infinity;
      resting = false;
      settle();
    };
    const key = () => {
      moved = performance.now();
      settle();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerdown", move);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("keydown", key);
    for (const name of ["play", "pause", "ended", "focus", "blur"]) el.addEventListener(name, settle);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerdown", move);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("keydown", key);
      for (const name of ["play", "pause", "ended", "focus", "blur"]) el.removeEventListener(name, settle);
    };
  }, [video, url]);
  return awake || full;
}

/** Draws one subtitle along the bottom of a frame: white, outlined in black, centred. */
export function drawSubtitle(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  text: string,
  width: number,
  height: number,
  family = "system-ui, sans-serif",
) {
  const size = Math.round(Math.min(width, height) * 0.052);
  ctx.save();
  ctx.font = `600 ${size}px ${family}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.lineWidth = size * 0.18;
  ctx.strokeStyle = "rgb(0 0 0 / 0.9)";
  ctx.fillStyle = "#fff";
  const lines = wrapSubtitle(text, (line) => ctx.measureText(line).width <= width * 0.86);
  const bottom = height - Math.round(height * 0.065);
  lines.forEach((line, i) => {
    const y = bottom - (lines.length - 1 - i) * size * 1.28;
    ctx.strokeText(line, width / 2, y);
    ctx.fillText(line, width / 2, y);
  });
  ctx.restore();
}

/** Thrown when this browser cannot decode or encode the film. */
export class BurnUnsupported extends Error {}

/**
 * Makes a copy of the film with the subtitles drawn into the picture. It runs in the
 * browser: every frame is decoded, drawn on a canvas with its subtitle and encoded again
 * as H.264, and the sound is carried over as it is. Nothing is uploaded.
 */
export async function burnSubtitles(url: string, cues: Cue[], onProgress?: (progress: number) => void) {
  if (typeof VideoEncoder === "undefined" || typeof OffscreenCanvas === "undefined") throw new BurnUnsupported();
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, Quality } =
    await import("mediabunny");
  const response = await fetch(url);
  if (!response.ok) throw new Error("The film is no longer available.");
  const input = new Input({ source: new BlobSource(await response.blob()), formats: ALL_FORMATS });
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const family = getComputedStyle(document.body).fontFamily || undefined;
  let canvas: OffscreenCanvas | undefined;
  let ctx: OffscreenCanvasRenderingContext2D | null = null;
  const conversion = await Conversion.init({
    input,
    output,
    showWarnings: false,
    video: {
      codec: "avc",
      // About twice what the film models deliver, so the second encode costs no visible detail.
      quality: new Quality("high"),
      forceTranscode: true,
      process: (sample) => {
        const cue = cueAt(cues, sample.timestamp);
        if (!cue) return sample;
        canvas ??= new OffscreenCanvas(sample.displayWidth, sample.displayHeight);
        ctx ??= canvas.getContext("2d");
        if (!ctx) throw new BurnUnsupported();
        sample.draw(ctx, 0, 0, canvas.width, canvas.height);
        drawSubtitle(ctx, cue.text, canvas.width, canvas.height, family);
        return canvas;
      },
    },
  });
  if (!conversion.isValid) throw new BurnUnsupported();
  conversion.onProgress = onProgress;
  await conversion.execute();
  if (!target.buffer) throw new Error("The film could not be written.");
  return new Blob([target.buffer], { type: "video/mp4" });
}

/** Starts a download of a file the browser made. `url` is an object URL the caller keeps. */
export function saveAs(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
}
