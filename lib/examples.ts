import barista from "./examples/barista.json";
import chase from "./examples/chase.json";
import market from "./examples/market.json";
import quiet from "./examples/quiet.json";
import storm from "./examples/storm.json";
import type { FilmOptions, Plan } from "./film";
import { GALLERY, galleryMedia } from "./gallery";
import type { FilmCheck, Project, Script } from "./types";

/**
 * What produced each gallery film, saved so an example can be opened as a full project:
 * the storyboard, the keyframes, the shot plan and the result of the automatic check.
 * Nothing here is generated when it is opened, so exploring an example costs no gems.
 *
 * `rebuilt` marks the two films rendered before the shot plan was a structured step. Their
 * original free-text shot lists were not kept, so the plan shown is rebuilt from the storyboard.
 * The checks are this app's own: the frame review by the director, and the line matcher
 * run on a local Parakeet transcript of each film (2026-12-18).
 */
interface Saved {
  idea: string;
  style: string;
  script: Script;
  plan: Plan;
  rebuilt: boolean;
  options: FilmOptions;
  seconds: number;
  check: FilmCheck;
}

const SAVED = { storm, barista, market, quiet, chase } as unknown as Record<string, Saved>;

export const hasExample = (slug: string) => slug in SAVED;

/** A gallery example as a project. Its media is in /public/gallery, so every URL is local. */
export function exampleProject(slug: string): Project | null {
  const saved = SAVED[slug];
  const item = GALLERY.find((g) => g.slug === slug);
  if (!saved || !item) return null;
  const media = galleryMedia(slug);
  const version = "example";
  return {
    id: "example-" + slug,
    example: slug,
    idea: saved.idea,
    style: saved.style,
    script: saved.script,
    sheets: saved.script.characters.map(() => null),
    currentVersionId: version,
    versions: [
      {
        id: version,
        requestId: "example",
        note: "Saved example",
        status: "ready",
        url: media.pageUrl,
        snapshot: saved.script,
        createdAt: 0,
      },
    ],
    filmOptions: saved.options,
    films: {
      [version]: {
        options: saved.options,
        review: false,
        keyframes: saved.script.panels.map((_, i) => ({ requestId: "example", url: `/gallery/${slug}/kf-${i + 1}.jpg` })),
        plan: saved.plan,
        seconds: saved.seconds,
        takes: [
          {
            requestId: "example",
            status: "ready",
            url: media.filmUrl,
            starts: [...item.starts],
            check: saved.check,
          },
        ],
        chosen: 0,
        status: "ready",
        createdAt: 0,
      },
    },
    createdAt: Date.now(),
  };
}

/** True when the plan shown for this example was rebuilt from its storyboard. */
export const exampleRebuilt = (slug?: string) => !!slug && !!SAVED[slug]?.rebuilt;
