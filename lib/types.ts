import { z } from "zod";
import type { FilmOptions, Plan } from "./film";

/** How tall a character is drawn next to an average adult. */
export const HEIGHTS = ["short", "average", "tall"] as const;
export type Height = (typeof HEIGHTS)[number];

/**
 * A character. Only the name is needed. `look` and `outfit` are drawn, so changing them means
 * a new design sheet; the rest shapes the writing and the film and never needs a redraw.
 */
export const CharacterSchema = z.object({
  name: z.string().max(40),
  /** Body and face: apparent age, build, hair, eyes, marks. On older scenes it also holds the outfit. */
  look: z.string().max(800),
  /** What they wear and carry. */
  outfit: z.string().max(400).optional(),
  height: z.enum(HEIGHTS).optional(),
  /** Who they are in the story and what they want. */
  role: z.string().max(200).optional(),
  /** How they act and talk. */
  personality: z.string().max(200).optional(),
  /** How the character sounds, for the film: age, pitch, texture, pace. */
  voice: z.string().max(160).optional(),
});
export type Character = z.infer<typeof CharacterSchema>;

/** The one-page script the director writes from the user's idea. */
export const ScriptSchema = z.object({
  title: z.string().min(1).max(80),
  logline: z.string().max(400),
  setting: z.string().max(600),
  characters: z.array(CharacterSchema).min(1).max(4),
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
  /** Set once the character is saved to the person's Mage account, where its portrait is kept for good. */
  mage?: { id: string; handle: string; url: string };
  interrupted?: boolean;
  requestId: string;
  status: "pending" | "ready" | "failed";
  url?: string;
  error?: string;
  /** The look and outfit this sheet was drawn from, to tell a costume change from a new character. */
  drawnFrom?: { look: string; outfit: string };
}

export interface PageVersion {
  /**
   * A note on the page that has not been read yet: the director decides whether it asks for
   * a repaint of the drawing or a rewrite of the story.
   */
  revise?: string;
  /** What the note turned out to ask for. A story note is drawn fresh from a rewritten storyboard. */
  routed?: "drawing" | "story";
  readyAt?: number;
  operation?: string;
  source?: string;
  instruction?: string;
  snapshot?: Script;
  references?: { name: string; url: string }[];
  changed?: number[];
  warning?: string;
  interrupted?: string;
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
  operation?: string;
  correction?: string;
  error?: string;
  failed?: boolean;
  requestId: string;
  url?: string;
}

/** What the automatic check found in a finished take. */
export type Coverage = "complete" | "partial" | "unavailable" | "failed";
export interface FilmCheck {
  dialogue?: Coverage;
  visual?: Coverage;
  suspectLines?: { shot: number; problem: string }[];
  /** What the transcriber heard, so a flagged line can be judged against it. */
  heard?: string;
  status: "checking" | "done";
  /** Lines the film was told to speak that were not heard in its audio. */
  missing: string[];
  /** Mistakes seen in sampled frames, such as something moving the wrong way. */
  issues: { shot: number; problem: string }[];
}

/** One render of the film. With two takes, both come from the same keyframes and plan. */
export interface Take {
  kept?: boolean;
  editConfirmed?: boolean;
  operation?: string;
  starts?: number[];
  approximate?: boolean;
  requestId: string;
  status: "pending" | "ready" | "failed" | "paused";
  url?: string;
  error?: string;
  check?: FilmCheck;
}

/**
 * A film is made in steps, and these fields record how far it got: keyframes (each panel
 * redrawn as an anime frame), the shot plan, an optional pause for review, then the takes.
 */
export interface Film {
  operation?: string;
  history?: Film[];
  repaint?: { index: number; old: Keyframe; correction: string; operation: string };
  touched?: Record<number, string[]>;
  /** Problems the check found in the take this film is a fix for, shown beside the shots they name. */
  flags?: { shot: number; problem: string }[];
  /** The shot the review opens on, 0-based. */
  focus?: number;
  options: FilmOptions;
  /** True when the user asked to review the shots before rendering. */
  review: boolean;
  keyframes: Keyframe[];
  plan?: Plan;
  seconds: number;
  takes: Take[];
  /** Index of the take being shown. */
  chosen: number;
  status: "pending" | "review" | "ready" | "failed" | "paused";
  error?: string;
  createdAt: number;
}

export interface Project {
  /** Last change, so the copy in this browser and the one in the account can tell which is newer. */
  updatedAt?: number;
  /** Set on a saved gallery example opened as a project: everything can be explored, nothing can be generated. */
  example?: string;
  receipts?: Record<string, number | null>;
  id: string;
  idea: string;
  /** A preset's id, or "custom" with `customStyle`. */
  style: string;
  /**
   * The user's own style: the art directions read from their picture, and the picture
   * itself (a small JPEG data URL), which goes to the page model as a style reference.
   */
  customStyle?: { page: string; anime: string; image: string };
  script?: Script;
  /** The storyboard as it was before the editor's last rewrite, so a rewrite can be taken back. */
  undo?: Script;
  /** True while the user is reviewing the storyboard before the first page is drawn. */
  review?: boolean;
  /** Characters the user added on the first screen: their look and the design sheet in progress. */
  preparingCast?: boolean;
  castRequests?: (Partial<Character> & { name: string; operation: string; requestId?: string })[];
  /**
   * Characters the story is written around: ones made on the first screen (described, or
   * uploaded with a sheet being drawn, by request id) and ones carried over from an earlier
   * scene (a finished sheet, by url).
   */
  given?: (Character & { requestId: string; url?: string; mage?: Sheet["mage"] })[];
  /** How many pages the idea was asked to be told in, until the story has been planned. */
  pages?: number;
  /** Set on a page of an ongoing story: which series it belongs to and where it comes in it. */
  series?: { id: string; page: number };
  /** What happened on the earlier pages, sent to the director so this page continues from them. */
  recap?: string;
  /**
   * Set on the pages of a story planned ahead: the user's own telling, what happens on each
   * page, and whether pages are drawn as they are written or wait on their storyboards.
   */
  story?: { idea: string; beats: string[]; draw: boolean };
  /**
   * Ways the story could go on from this page, written by the director once it is drawn. Kept
   * by page version, since a redraw or an edit changes what there is to go on from.
   */
  ideas?: Record<string, string[]>;
  /**
   * The cover of the story this page belongs to, kept on its first page: the title lettered
   * on it, and the drawing as a Mage request.
   */
  cover?: { title: string; requestId: string; status: "pending" | "ready" | "failed"; url?: string; error?: string };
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

/** What Koma keeps about a saved character beyond Mage's 500-character notes. */
export interface CharacterNotes {
  id: string;
  look: string;
  voice?: string;
}

/** A character in the person's Mage account, ready to cast: its portrait, handle, look and voice. */
export interface AccountCharacter {
  id: string;
  handle: string;
  name: string;
  look: string;
  voice?: string;
  url: string;
  hasVoiceClip: boolean;
}
