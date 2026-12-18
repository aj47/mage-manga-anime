"use client";

import { matchCuts, stripTimes } from "../cuts";
import { intervals } from "../film";
import { downloadUrl } from "./api";

const width = 320;

function loaded(target: HTMLVideoElement, event: "loadeddata" | "seeked") {
  return new Promise<void>((resolve, reject) => {
    const done = (e?: Event) => {
      clearTimeout(timer);
      target.removeEventListener(event, done);
      target.removeEventListener("error", done);
      if (e?.type === event) resolve();
      else reject(new Error("Video decoding unavailable"));
    };
    const timer = setTimeout(done, 12000);
    target.addEventListener(event, done);
    target.addEventListener("error", done);
  });
}

/** Seek a local blob, never the remote file per sample. Keep the visible player independent. */
export async function analyzeFilm(url: string, planned: number[], references: string[]) {
  const res = await fetch(downloadUrl(url, "film.mp4"), { signal: AbortSignal.timeout(45000) });
  if (!res.ok) throw new Error("Film unavailable");
  const objectUrl = URL.createObjectURL(await res.blob());
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    const ready = loaded(video, "loadeddata");
    video.src = objectUrl;
    await ready;
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0 || duration > 32 || duration <= planned[planned.length - 1])
      throw new Error("Unexpected film length");
    const thumb = document.createElement("canvas");
    thumb.width = 32;
    thumb.height = 18;
    const small = thumb.getContext("2d", { willReadFrequently: true })!;
    function rgb(source: CanvasImageSource) {
      small.drawImage(source, 0, 0, 32, 18);
      const rgba = small.getImageData(0, 0, 32, 18).data;
      const bytes = new Uint8Array(32 * 18 * 3);
      for (let i = 0, k = 0; i < rgba.length; i += 4) {
        bytes[k++] = rgba[i];
        bytes[k++] = rgba[i + 1];
        bytes[k++] = rgba[i + 2];
      }
      return bytes;
    }
    const refs = await Promise.all(
      references.map(async (src) => {
        try {
          const image = new Image();
          image.src = downloadUrl(src, "frame.jpg");
          await Promise.race([image.decode(), new Promise((_, reject) => setTimeout(reject, 6000))]);
          return rgb(image);
        } catch {
          return undefined;
        }
      }),
    );
    const end = Date.now() + 60000;
    async function seek(time: number) {
      if (Date.now() > end) throw new Error("Decode timeout");
      const t = Math.min(time, duration - 0.01);
      if (Math.abs(video.currentTime - t) < 0.0001) return;
      const done = loaded(video, "seeked");
      video.currentTime = t;
      await done;
    }
    const map = await matchCuts(planned, duration, refs, async (time) => {
      await seek(time + 0.005);
      return rgb(video);
    });
    const canvas = document.createElement("canvas");
    canvas.width = width * 4;
    canvas.height = Math.round((width * video.videoHeight) / video.videoWidth);
    const ctx = canvas.getContext("2d")!;
    const strips: string[] = [];
    for (const { from, to } of intervals(map.starts, duration)) {
      const times = stripTimes(from, to);
      for (const [i, t] of times.entries()) {
        await seek(t);
        ctx.drawImage(video, i * width, 0, width, canvas.height);
      }
      strips.push(canvas.toDataURL("image/jpeg", 0.7));
    }
    return { ...map, strips };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}
