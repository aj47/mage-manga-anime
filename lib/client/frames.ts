"use client";

const FRAMES = 4;
const WIDTH = 320;

/**
 * Samples a finished film into one strip of frames per shot, for the automatic check.
 * It is done here in the browser because a serverless function has no video decoder,
 * and a few small JPEG strips are far lighter to send than the film itself.
 */
export async function filmStrips(url: string, shots: { from: number; to: number }[]): Promise<string[]> {
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  // Pixels are only readable from a same-origin video, so remote films come through our proxy.
  video.src = url.startsWith("/") ? url : `/api/download?url=${encodeURIComponent(url)}&name=film.mp4`;
  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(new Error("Could not load the film."));
  });

  const height = Math.round((WIDTH * video.videoHeight) / video.videoWidth);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * FRAMES;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  const seek = (time: number) =>
    new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
      video.currentTime = Math.min(time, Math.max(0, video.duration - 0.05));
    });

  const strips: string[] = [];
  for (const shot of shots) {
    // Stay a little inside the shot, so a frame from the neighbouring shot never leaks in.
    const start = shot.from + 0.25;
    const span = Math.max(0.1, shot.to - shot.from - 0.5);
    for (let i = 0; i < FRAMES; i++) {
      await seek(start + (span * i) / (FRAMES - 1));
      context.drawImage(video, i * WIDTH, 0, WIDTH, height);
    }
    strips.push(canvas.toDataURL("image/jpeg", 0.7));
  }
  video.removeAttribute("src");
  video.load();
  return strips;
}
