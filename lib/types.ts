import { z } from "zod";
import type { FilmOptions } from "./film";

/** The one-page script the director writes from the user's idea. */
export const ScriptSchema = z.object({
  title: z.string().min(1).max(80),
  logline: z.string().max(400),
  setting: z.string().max(600),
  characters: z
    .array(z.object({ name: z.string().max(40), look: z.string().max(800) }))
    .min(1)
    .max(4),
  panels: z
    .array(
      z.object({
        shot: z.string().max(160),
        description: z.string().max(900),
        dialogue: z
          .array(z.object({ speaker: z.string().max(40), line: z.string().max(200) }))
          .max(2)
          .default([]),
        sfx: z.string().max(60).nullish(),
        motion: z.string().max(500),
      }),
    )
    .min(3)
    .max(6),
});
export type Script = z.infer<typeof ScriptSchema>;

export type JobStatus = "queued" | "in_progress" | "completed" | "failed" | "cancelled";

/** A Mage request, reduced to what the browser needs. */
export interface Job {
  id: string;
  status: JobStatus;
  url?: string;
  width?: number;
  height?: number;
  gems?: number;
  error?: { code: string; message: string };
}

/** A character's design sheet: three views of the character, used as a reference image. */
export interface Sheet {
  requestId: string;
  status: "pending" | "ready" | "failed";
  url?: string;
  error?: string;
}

export interface PageVersion {
  id: string;
  requestId: string;
  /** Fingerprint of the storyboard and cast this version was drawn from. */
  drawnFrom?: string;
  /** What produced this version: "First draft", "Redraw", or the edit instruction. */
  note: string;
  status: "pending" | "ready" | "failed";
  url?: string;
  error?: string;
  createdAt: number;
}

export interface Keyframe {
  requestId: string;
  url?: string;
}

/**
 * A film is made in three steps, and these fields record how far it got:
 * keyframes (each panel redrawn as an anime frame), the shot list, then the animation.
 */
export interface Film {
  options: FilmOptions;
  keyframes: Keyframe[];
  requestId: string;
  status: "pending" | "ready" | "failed";
  url?: string;
  error?: string;
  seconds: number;
  createdAt: number;
}

export interface Project {
  id: string;
  idea: string;
  style: string;
  script?: Script;
  /** True while the user is reviewing the storyboard before the first page is drawn. */
  review?: boolean;
  /** Design sheets, in the same order as `script.characters`. */
  sheets?: (Sheet | null)[];
  versions: PageVersion[];
  currentVersionId?: string;
  /** One film per page version, keyed by version id. */
  films: Record<string, Film>;
  filmOptions?: FilmOptions;
  error?: string;
  createdAt: number;
}
