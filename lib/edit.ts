import sharp from "sharp";
import { isMock } from "./mage";

/**
 * The smallest canvas of exactly 2:3 that holds a `width` × `height` page.
 *
 * Nano Banana edits in place only when the canvas it is asked for matches its input. It
 * takes fixed ratios, and GPT Image 2.6's "2:3" page is 1664×2432, so asked for 2:3 it had
 * to recompose the whole page. Padded to exact 2:3 first, three chained edits left the
 * untouched panels at SSIM 0.99 (bakeoff/out/edit-retest, 2026-12-19).
 */
export function twoByThree(width: number, height: number) {
  if (height * 2 >= width * 3) {
    const h = Math.ceil(height / 3) * 3;
    return { width: (h / 3) * 2, height: h };
  }
  const w = Math.ceil(width / 2) * 2;
  return { width: w, height: (w / 2) * 3 };
}

const fromMage = (url: URL) => url.protocol === "https:" && /(^|\.)mage\.space$/.test(url.hostname);

/**
 * The page as Nano Banana should see it: unchanged when it is already exactly 2:3 (every page
 * Nano has edited), otherwise centred on white paper as a JPEG data URL. Falls back to the
 * original URL if the page cannot be read, so an edit never fails on this step.
 */
export async function pageForEdit(imageUrl: string): Promise<string> {
  if (isMock) return imageUrl;
  try {
    const url = new URL(imageUrl);
    if (!fromMage(url)) return imageUrl;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return imageUrl;
    const input = Buffer.from(await res.arrayBuffer());
    const { width, height } = await sharp(input).metadata();
    if (!width || !height) return imageUrl;
    const target = twoByThree(width, height);
    if (target.width === width && target.height === height) return imageUrl;
    const top = Math.floor((target.height - height) / 2);
    const left = Math.floor((target.width - width) / 2);
    const padded = await sharp(input)
      .extend({
        top,
        bottom: target.height - height - top,
        left,
        right: target.width - width - left,
        background: { r: 255, g: 255, b: 255 },
      })
      .jpeg({ quality: 95 })
      .toBuffer();
    return `data:image/jpeg;base64,${padded.toString("base64")}`;
  } catch {
    return imageUrl;
  }
}
