import { z } from "zod";

/**
 * Art directions. `page` steers the image model, `anime` steers the video model.
 * `plain` says what the look is to someone who has never heard the manga term, and
 * /public/styles/<id>.jpg shows it: the same character drawn with each `page` direction.
 */
export const STYLES = [
  {
    id: "shonen",
    label: "Shonen",
    plain: "Bold action",
    hint: "Bold action: thick ink, speed lines, high contrast",
    page: "black-and-white shonen manga, bold confident ink lines, dramatic speed lines, high-contrast blacks, screentone shading, dynamic foreshortening",
    anime:
      "modern shonen TV anime, crisp cel shading, vivid saturated colour, dynamic sakuga action, dramatic rim lighting",
  },
  {
    id: "shojo",
    label: "Shojo",
    plain: "Soft and sweet",
    hint: "Soft and sweet: fine lines, big eyes, flowers and sparkles",
    page: "black-and-white shojo manga, fine delicate linework, large expressive eyes, flower and sparkle screentones, airy open panels",
    anime:
      "soft pastel shojo anime, gentle bloom lighting, delicate line art, warm colour palette, floating petals and light particles",
  },
  {
    id: "seinen",
    label: "Seinen",
    plain: "Gritty and real",
    hint: "Gritty and real: realistic faces, heavy shadow, rain and texture",
    page: "black-and-white seinen manga, detailed realistic draftsmanship, heavy cross-hatching, deep blacks, cinematic wide panels, gritty texture",
    anime:
      "cinematic seinen anime film, muted realistic palette, detailed painted backgrounds, moody volumetric lighting, restrained camera",
  },
  {
    id: "colour",
    label: "Full colour",
    plain: "Painted colour",
    hint: "Painted colour: the page is drawn in full colour, like a film still",
    page: "full-colour manga page, painterly cel shading, rich cinematic colour, clean ink outlines",
    anime:
      "theatrical anime film look, painterly backgrounds, luminous colour, fluid character animation",
  },
] as const;

export type StyleId = (typeof STYLES)[number]["id"];

/**
 * A style of the user's own: the two art directions, written from a picture they uploaded.
 * It travels with every request in place of a preset's id, so the server keeps nothing.
 */
export const CustomStyleSchema = z.object({
  page: z.string().trim().min(8).max(400),
  anime: z.string().trim().min(8).max(400),
});
export type CustomStyle = z.infer<typeof CustomStyleSchema>;

/** What a request names as its style: a preset's id, or the user's own directions. */
export const StyleSchema = z.union([z.string().max(20), CustomStyleSchema]);
export type StyleInput = z.infer<typeof StyleSchema>;

const CUSTOM = { id: "custom", label: "Custom", plain: "Custom style", hint: "Drawn in the style of an uploaded picture" };

export function getStyle(style: StyleInput) {
  if (typeof style !== "string") return { ...CUSTOM, ...style };
  // The bare id is all a share link carries; it is enough to name the style, not to draw it.
  if (style === CUSTOM.id) return { ...CUSTOM, page: STYLES[3].page, anime: STYLES[3].anime };
  return STYLES.find((s) => s.id === style) ?? STYLES[0];
}

/**
 * Panel layouts on a 6x6 grid, as [colStart, colEnd, rowStart, rowEnd] CSS grid lines.
 * Used for the storyboard shown while the page is drawn, and for mock pages.
 */
export const LAYOUTS: Record<number, [number, number, number, number][]> = {
  3: [
    [1, 7, 1, 3],
    [1, 7, 3, 5],
    [1, 7, 5, 7],
  ],
  4: [
    [1, 7, 1, 3],
    [1, 4, 3, 5],
    [4, 7, 3, 5],
    [1, 7, 5, 7],
  ],
  5: [
    [1, 7, 1, 3],
    [1, 4, 3, 5],
    [4, 7, 3, 5],
    [1, 3, 5, 7],
    [3, 7, 5, 7],
  ],
  6: [
    [1, 5, 1, 3],
    [5, 7, 1, 3],
    [1, 3, 3, 5],
    [3, 7, 3, 5],
    [1, 4, 5, 7],
    [4, 7, 5, 7],
  ],
};
