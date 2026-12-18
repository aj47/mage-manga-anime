"use client";

import { toSrt, zip } from "../export";
import type { Cue } from "../subtitles";
import { downloadUrl } from "./api";
import type { PanelBox } from "./panels";
import { BurnUnsupported } from "./subtitles";

/** A result as bytes. Mage's files come through the download proxy, which this origin may read. */
export async function fetchBlob(url: string, name = "file") {
  const response = await fetch(downloadUrl(url, name));
  if (!response.ok) throw new Error("That file is no longer available.");
  return response.blob();
}

/** Cuts each panel out of the page at the page's full resolution, as PNGs in reading order. */
export async function cropPanels(page: Blob, boxes: PanelBox[]) {
  const bitmap = await createImageBitmap(page);
  try {
    return await Promise.all(
      boxes.map(async (box) => {
        const x = Math.round(box.x * bitmap.width);
        const y = Math.round(box.y * bitmap.height);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.min(bitmap.width - x, Math.round(box.w * bitmap.width)));
        canvas.height = Math.max(1, Math.min(bitmap.height - y, Math.round(box.h * bitmap.height)));
        canvas.getContext("2d")!.drawImage(bitmap, -x, -y);
        return new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The panel could not be saved."))), "image/png"),
        );
      }),
    );
  } finally {
    bitmap.close();
  }
}

/**
 * One shot of the film as its own clip: the picture between two cuts is encoded again so
 * the clip starts on its exact first frame, and the sound for that stretch comes with it.
 * `to` is left out for the last shot, which runs to the end of the film.
 */
export async function cutShot(film: Blob, from: number, to?: number, onProgress?: (progress: number) => void) {
  if (typeof VideoEncoder === "undefined") throw new BurnUnsupported();
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, Quality } =
    await import("mediabunny");
  const input = new Input({ source: new BlobSource(film), formats: ALL_FORMATS });
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const conversion = await Conversion.init({
    input,
    output,
    showWarnings: false,
    trim: { start: from, end: to },
    video: { codec: "avc", quality: new Quality("high"), forceTranscode: true },
  });
  if (!conversion.isValid) throw new BurnUnsupported();
  conversion.onProgress = onProgress;
  await conversion.execute();
  if (!target.buffer) throw new Error("The clip could not be written.");
  return new Blob([target.buffer], { type: "video/mp4" });
}

/** Everything a scene is made of, for `exportEverything`. Only what exists is given. */
export interface Scene {
  pageUrl: string;
  boxes: PanelBox[];
  /** The anime frame each shot was animated from, in order. */
  frames: (string | undefined)[];
  filmUrl?: string;
  /** When each shot starts in the film, in seconds. */
  starts?: number[];
  cues?: Cue[];
  /** The storyboard, the shot plan and the settings, saved as story.json. */
  story: unknown;
}

const bytes = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const extension = (url: string, fallback: string) => url.match(/\.(png|jpe?g|webp|mp4)(\?|$)/i)?.[1].toLowerCase() ?? fallback;

/**
 * The whole scene in one zip: the page, each panel, each anime frame, the film, each shot
 * as a clip, the subtitles and the story. A part that fails is left out, not fatal, and
 * its name is returned so the user can be told.
 */
export async function exportEverything(scene: Scene, onProgress?: (progress: number) => void) {
  const files: { name: string; data: Uint8Array }[] = [];
  const missed: string[] = [];
  const shots = scene.filmUrl && scene.starts ? scene.starts.length : 0;
  const steps = 2 + scene.frames.length + (scene.filmUrl ? 1 : 0) + shots;
  let done = 0;
  const step = () => onProgress?.(++done / steps);
  const attempt = async (label: string, work: () => Promise<void>) => {
    try {
      await work();
    } catch {
      missed.push(label);
    }
    step();
  };

  let page: Blob | undefined;
  await attempt("the page", async () => {
    page = await fetchBlob(scene.pageUrl, "page");
    files.push({ name: `page.${extension(scene.pageUrl, "png")}`, data: await bytes(page) });
  });
  await attempt("the panels", async () => {
    if (!page || !scene.boxes.length) return;
    const panels = await cropPanels(page, scene.boxes);
    for (const [i, panel] of panels.entries()) files.push({ name: `panels/panel-${i + 1}.png`, data: await bytes(panel) });
  });
  for (const [i, url] of scene.frames.entries())
    await attempt(`frame ${i + 1}`, async () => {
      if (!url) return;
      files.push({ name: `frames/frame-${i + 1}.${extension(url, "jpg")}`, data: await bytes(await fetchBlob(url, "frame")) });
    });
  if (scene.filmUrl) {
    let film: Blob | undefined;
    await attempt("the film", async () => {
      film = await fetchBlob(scene.filmUrl!, "film.mp4");
      files.push({ name: "film.mp4", data: await bytes(film) });
    });
    for (let i = 0; i < shots; i++)
      await attempt(`shot ${i + 1}`, async () => {
        if (!film) throw new Error("no film");
        files.push({ name: `shots/shot-${i + 1}.mp4`, data: await bytes(await cutShot(film, scene.starts![i], scene.starts![i + 1])) });
      });
  }
  if (scene.cues?.length) files.push({ name: "subtitles.srt", data: new TextEncoder().encode(toSrt(scene.cues)) });
  files.push({ name: "story.json", data: new TextEncoder().encode(JSON.stringify(scene.story, null, 2)) });
  return { blob: new Blob(zip(files) as BlobPart[], { type: "application/zip" }), missed };
}
