"use client";

import { jpegInfo, pdf, toSrt, zip } from "../export";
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

/** A picture as JPEG bytes with its size, as a PDF takes it. One that is already a JPEG is used untouched. */
async function asJpeg(blob: Blob) {
  const data = new Uint8Array(await blob.arrayBuffer());
  const info = jpegInfo(data);
  if (info) return { data, ...info };
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  bitmap.close();
  const jpeg = new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 })).arrayBuffer());
  return { data: jpeg, width: canvas.width, height: canvas.height, components: 3 };
}

/** A whole manga as one PDF: the pictures in order, cover first, one to a page at full quality. */
export async function mangaPdf(urls: string[], title: string, onProgress?: (progress: number) => void) {
  const images = [];
  for (const [index, url] of urls.entries()) {
    images.push(await asJpeg(await fetchBlob(url, `page-${index + 1}.jpg`)));
    onProgress?.((index + 1) / urls.length);
  }
  return new Blob(pdf(images, title) as BlobPart[], { type: "application/pdf" });
}

/** Every film of a story in one zip, named in page order. */
export async function filmsZip(films: { name: string; url: string }[], onProgress?: (progress: number) => void) {
  const files = [];
  for (const [index, film] of films.entries()) {
    files.push({ name: film.name, data: new Uint8Array(await (await fetchBlob(film.url, film.name)).arrayBuffer()) });
    onProgress?.((index + 1) / films.length);
  }
  return new Blob(zip(files) as BlobPart[], { type: "application/zip" });
}

/**
 * Joins a story's films into one, in order. It runs in the browser: each film is decoded and
 * every frame and stretch of sound is encoded again into a single H.264 file with its time
 * moved along by the films before it. A film of another size is fitted to the first one's.
 * With `maxBytes`, the file is kept under that size for sharing: the picture is given the
 * bitrate that fits, and is made 720p when that bitrate is too low for 1080p. Nothing is uploaded.
 */
export async function joinFilms(urls: string[], onProgress?: (progress: number) => void, maxBytes?: number) {
  if (typeof VideoEncoder === "undefined" || typeof AudioEncoder === "undefined") throw new BurnUnsupported();
  const { ALL_FORMATS, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget, Input, Mp4OutputFormat, Output, Quality, VideoSampleSink, VideoSampleSource } =
    await import("mediabunny");
  // Fetching takes a small part of the time; the rest of the bar follows the encoding.
  const parts = [];
  for (const [index, url] of urls.entries()) {
    const input = new Input({ source: new BlobSource(await fetchBlob(url, `film-${index + 1}.mp4`)), formats: ALL_FORMATS });
    const picture = await input.getPrimaryVideoTrack();
    if (!picture || !(await picture.canDecode())) throw new BurnUnsupported();
    const sound = await input.getPrimaryAudioTrack();
    parts.push({ picture, sound: sound && (await sound.canDecode()) ? sound : null, length: await input.computeDuration() });
    onProgress?.(((index + 1) / urls.length) * 0.1);
  }
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
  // What is left for the picture each second once the sound and the file's own overhead are taken out.
  const soundRate = 128_000;
  const pictureRate = maxBytes ? Math.max(400_000, Math.floor((maxBytes * 8 * 0.94) / total - soundRate)) : 0;
  // About twice what the film models deliver, so the second encode costs no visible detail.
  const video = new VideoSampleSource(maxBytes ? { codec: "avc", bitrate: pictureRate } : { codec: "avc", quality: new Quality("high") });
  output.addVideoTrack(video);
  // The film models write sound at 32 kHz, which browsers will not encode as AAC, so it is
  // brought to 48 kHz stereo on the way through. That also evens out films that differ.
  const audio = parts.some((part) => part.sound)
    ? new AudioSampleSource({
        codec: "aac",
        ...(maxBytes ? { bitrate: soundRate } : { quality: new Quality("high") }),
        transform: { sampleRate: 48000, numberOfChannels: 2 },
      })
    : null;
  if (audio) output.addAudioTrack(audio);
  await output.start();
  // Under about 2.5 megabits a second, 1080p turns to blocks, so a tight file is made 720p.
  const full = parts[0].picture;
  const shrink = maxBytes && pictureRate < 2_500_000 ? Math.min(1, 720 / Math.min(full.displayWidth, full.displayHeight)) : 1;
  const width = Math.round((full.displayWidth * shrink) / 2) * 2;
  const height = Math.round((full.displayHeight * shrink) / 2) * 2;
  let offset = 0;
  // Set when either the picture or the sound fails, so the other stops instead of running on.
  let failed = false;
  try {
    for (const part of parts) {
      const start = offset;
      const pictures = (async () => {
        for await (const sample of new VideoSampleSink(part.picture).samples()) {
          if (failed) return sample.close();
          const fitted = sample.displayWidth === width && sample.displayHeight === height ? sample : await sample.transform({ width, height, fit: "contain" });
          if (fitted !== sample) sample.close();
          fitted.setTimestamp(start + Math.max(0, fitted.timestamp));
          await video.add(fitted);
          onProgress?.(0.1 + 0.9 * Math.min(1, fitted.timestamp / total));
          fitted.close();
        }
      })();
      const sounds = (async () => {
        if (!audio || !part.sound) return;
        for await (const sample of new AudioSampleSink(part.sound).samples()) {
          if (failed) return sample.close();
          sample.setTimestamp(start + Math.max(0, sample.timestamp));
          await audio.add(sample);
          sample.close();
        }
      })();
      const done = await Promise.allSettled([pictures, sounds]);
      const broken = done.find((result) => result.status === "rejected");
      if (broken) throw (broken as PromiseRejectedResult).reason;
      offset += part.length;
    }
  } catch (error) {
    failed = true;
    await output.cancel().catch(() => undefined);
    throw error;
  }
  await output.finalize();
  if (!target.buffer) throw new Error("The film could not be written.");
  return new Blob([target.buffer], { type: "video/mp4" });
}
