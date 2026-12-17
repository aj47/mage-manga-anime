"use client";

/** A panel's box on the page, in fractions of the page's width and height. */
export interface PanelBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const SIZE = 240;

/**
 * Finds the panels of a manga page from its pixels, in reading order.
 *
 * A page is panels separated by gutters of blank paper that all connect to the page edge.
 * So: flood the near-white area inward from the border, and whatever the flood cannot reach
 * is a panel. Speech bubbles are white too, but they are enclosed by their panel's border,
 * so the flood never enters them. This runs in the browser in a few milliseconds, costs
 * nothing, and its boxes are exact, where asking a vision model for coordinates is slow and
 * approximate. Returns [] when the page has no clear gutters (borderless or full-bleed art).
 */
export async function findPanels(url: string): Promise<PanelBox[]> {
  const image = await load(url);
  const w = SIZE;
  const h = Math.round((SIZE * image.naturalHeight) / image.naturalWidth);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return [];
  context.drawImage(image, 0, 0, w, h);
  const { data } = context.getImageData(0, 0, w, h);

  // The gutter colour is whatever the page corners are (white paper, or black for dark pages).
  const corner = (data[0] + data[1] + data[2]) / 3;
  const light = corner > 128;
  const blank = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const value = (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3;
    blank[i] = (light ? value > 225 : value < 30) ? 1 : 0;
  }

  // Flood the gutter from every border pixel. label: 1 = gutter, 2+ = panel ids.
  const label = new Int32Array(w * h);
  const stack: number[] = [];
  const flood = (start: number, id: number, match: 0 | 1) => {
    stack.push(start);
    label[start] = id;
    let minX = w, minY = h, maxX = 0, maxY = 0, area = 0;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w, y = (i - x) / w;
      area++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        // Inside a panel everything counts, blank or not, so bubbles stay part of their panel.
        if (n >= 0 && !label[n] && (match === 1 ? blank[n] === 1 : true)) {
          label[n] = id;
          stack.push(n);
        }
      }
    }
    return { minX, minY, maxX, maxY, area };
  };
  for (let x = 0; x < w; x++) for (const i of [x, (h - 1) * w + x]) if (blank[i] && !label[i]) flood(i, 1, 1);
  for (let y = 0; y < h; y++) for (const i of [y * w, y * w + w - 1]) if (blank[i] && !label[i]) flood(i, 1, 1);

  const boxes: PanelBox[] = [];
  let id = 2;
  for (let i = 0; i < w * h; i++) {
    if (label[i]) continue;
    const { minX, minY, maxX, maxY, area } = flood(i, id++, 0);
    // Ignore specks: stray marks in the gutter, page numbers, signatures.
    if (area < w * h * 0.025) continue;
    boxes.push({ x: minX / w, y: minY / h, w: (maxX - minX + 1) / w, h: (maxY - minY + 1) / h });
  }

  // One box covering the page means the gutters were not found.
  if (boxes.length < 2 || boxes.some((b) => b.w * b.h > 0.9)) return [];
  return readingOrder(boxes);
}

/** Left to right, top to bottom: rows first, where a row is panels whose tops are close. */
function readingOrder(boxes: PanelBox[]) {
  const sorted = [...boxes].sort((a, b) => a.y - b.y);
  const rows: PanelBox[][] = [];
  for (const box of sorted) {
    const row = rows.at(-1);
    if (row && box.y < row[0].y + row[0].h * 0.5) row.push(box);
    else rows.push([box]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.x - b.x));
}

/** Says where a box is in words an image model can follow, for edit instructions. */
export function describeBox(box: PanelBox) {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const row = cy < 0.34 ? "top" : cy > 0.66 ? "bottom" : "middle";
  const column = box.w > 0.7 ? "full-width" : cx < 0.4 ? "left" : cx > 0.6 ? "right" : "centre";
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  return `the ${row} ${column} panel (from ${pct(box.x)} to ${pct(box.x + box.w)} across and ${pct(box.y)} to ${pct(box.y + box.h)} down the page)`;
}

function load(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    // Pixels are only readable from a same-origin image, so remote pages come through our proxy.
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load the page."));
    image.src = url.startsWith("/") ? url : `/api/download?url=${encodeURIComponent(url)}&name=page`;
  });
}
