"use client";

/**
 * Shrinks an uploaded picture to a JPEG data URL. References only need to show a face and an
 * outfit, and the request body is capped at 4.5 MB, so the longest side is held to `max` pixels.
 */
export async function fileToDataUrl(file: File, max = 1280, quality = 0.88): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", quality);
}
