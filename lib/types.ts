import { z } from "zod";
import type { FilmOptions, Plan } from "./film";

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

/** What the automatic check found in a finished take. */
export interface FilmCheck {
  status: "checking" | "done";
  /** Lines the film was told to speak that were not heard in its audio. */
  missing: string[];
  /** Mistakes seen in sampled frames, such as something moving the wrong way. */
  issues: { shot: number; problem: string }[];
}

/** One render of the film. With two takes, both come from the same keyframes and plan. */
export interface Take {
  requestId: string;
  status: "pending" | "ready" | "failed";
  url?: string;
  error?: string;
  check?: FilmCheck;
}

/**
 * A film is made in steps, and these fields record how far it got: keyframes (each panel
 * redrawn as an anime frame), the shot plan, an optional pause for review, then the takes.
 */
export interface Film {
  options: FilmOptions;
  /** True when the user asked to review the shots before rendering. */
  review: boolean;
  keyframes: Keyframe[];
  plan?: Plan;
  seconds: number;
  takes: Take[];
  /** Index of the take being shown. */
  chosen: number;
  status: "pending" | "review" | "ready" | "failed";
  error?: string;
  createdAt: number;
}

export interface Project {
  id: string;
  idea: string;
  style: string;
  script?: Script;
  /** True while the user is reviewing the storyboard before the first page is drawn. */
  review?: boolean;
  /** Characters the user added on the first screen: their look and the design sheet in progress. */
  given?: { name: string; look: string; requestId: string }[];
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
