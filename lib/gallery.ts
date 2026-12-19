import type { Cue } from "./subtitles";

// Manually checked gallery cuts at 24 fps. Hit areas are fractions of page size.
const boxes = (values: number[][]) => values.map(([x, y, w, h]) => ({ x: x / 100, y: y / 100, w: w / 100, h: h / 100 }));

/**
 * Subtitles for the gallery films, timed to when each line is heard (a local Parakeet
 * transcript of each film, 2026-12-18) rather than to its planned shot. A film can say a
 * line a shot late or leave one out, and these films did both.
 */
const subtitles = (values: [number, number, string][]): Cue[] => values.map(([from, to, text]) => ({ from, to, text }));

/** Finished examples shown on the landing page. Their media is in /public/gallery, made with this app. */
export const GALLERY = [
  {
    slug: "storm",
    seconds: 15,
    cues: subtitles([
      [0.15, 4.6, "Little runner... the storm takes everything tonight."],
      [4.6, 6.3, "Not this letter."],
      [11.75, 13.84, "Special delivery, Mr. Oda!"],
      [13.84, 15, "...From my daughter?"],
    ]),
    focus: 2,
    starts: [0, 69, 141, 209, 271].map((n) => n / 24),
    boxes: boxes([
      [0, 0, 100, 25],
      [0, 25, 100, 18],
      [0, 43, 50, 28],
      [50, 43, 50, 28],
      [0, 71, 100, 29],
    ]),
    title: "Last Letter, Lightning Run",
    logline:
      "A teenage courier races a furious storm spirit across neon rooftops to hand one final letter to a waiting old man.",
    idea: "A courier girl outruns a storm spirit across neon rooftops to deliver one last letter.",
    style: "shonen",
  },
  {
    slug: "barista",
    seconds: 20,
    cues: subtitles([
      [4.2, 7.0, "Um... still open?"],
      [7.8, 12.4, "M-my first customer..."],
      [15.25, 18.3, "...This is the best I've had."],
    ]),
    focus: 1,
    starts: [0, 69, 147, 236, 318, 416].map((n) => n / 24),
    boxes: boxes([
      [0, 0, 100, 20],
      [0, 20, 50, 26],
      [50, 20, 50, 26],
      [0, 46, 39, 28],
      [39, 46, 61, 28],
      [0, 74, 100, 26],
    ]),
    title: "First Cup, First Spark",
    logline: "A nervous robot barista pours her first-ever cup of coffee for a lonely rainy-night customer.",
    idea: "A shy robot barista serves its very first customer on a rainy night.",
    style: "shojo",
  },
  {
    slug: "market",
    seconds: 15,
    cues: subtitles([
      [2.7, 5.9, "Hey! That's my last dumpling!"],
      [11.9, 15, "Fine. Keep it. Bring them back tomorrow."],
    ]),
    focus: 2,
    starts: [0, 55, 119, 190, 255].map((n) => n / 24),
    boxes: boxes([
      [0, 0, 100, 22],
      [0, 22, 46, 27],
      [46, 22, 54, 27],
      [0, 49, 100, 18],
      [0, 67, 100, 33],
    ]),
    title: "The Last Dumpling",
    logline: "A furious night-market chef chases a raccoon who stole his last dumpling, only to discover why it needed it.",
    idea: "A chef chases a raccoon that stole the last dumpling through a crowded night market.",
    style: "colour",
  },
  {
    slug: "quiet",
    seconds: 15,
    cues: subtitles([
      [2.3, 5.36, "I got the Osaka job. I leave Friday."],
      [5.36, 8.8, "I'm going too. Sapporo, Sunday."],
      [9.1, 12.08, "Twenty years, and we both chickened out."],
      [12.08, 14.9, "Keep it. Return it someday."],
    ]),
    focus: 1,
    starts: [0, 53, 124, 196, 281].map((n) => n / 24),
    boxes: boxes([
      [0, 0, 100, 25.5],
      [0, 25.5, 55, 29],
      [55, 25.5, 45, 29],
      [0, 54.5, 100, 19],
      [0, 73.5, 100, 26.5],
    ]),
    title: "One Umbrella, Two Roads",
    logline:
      "Huddled under one umbrella at a rainy bus stop, two lifelong friends confess they are both leaving town, and part with a gift.",
    idea: "Two old friends share one umbrella at a bus stop in the rain and finally admit they are moving to different cities.",
    style: "seinen",
  },
  {
    slug: "chase",
    seconds: 15,
    cues: subtitles([
      [3.1, 5.4, "Missed me, junk heap!"],
      [7.0, 9.2, "The bridge is out..."],
      [9.2, 11.2, "Then we fly."],
    ]),
    focus: 4,
    starts: [0, 58, 139, 211, 276].map((n) => n / 24),
    boxes: boxes([
      [0, 0, 100, 18],
      [0, 18, 100, 30],
      [0, 48, 55, 24.5],
      [55, 48, 45, 24.5],
      [0, 72.5, 100, 27.5],
    ]),
    title: "Rust Against Giants",
    logline:
      "A scrappy girl on a dying motorbike leads a colossal walking machine down a desert highway toward a broken bridge only she dares to jump.",
    idea: "A girl on a rusty motorbike outruns a giant walking machine across a desert highway at sunset.",
    style: "shonen",
  },
] as const;

export const galleryMedia = (slug: string) => ({
  pageUrl: `/gallery/${slug}/page.jpg`,
  filmUrl: `/gallery/${slug}/film.mp4`,
  posterUrl: `/gallery/${slug}/poster.jpg`,
});
