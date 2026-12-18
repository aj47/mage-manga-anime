import { z } from "zod";

/**
 * Everything about a film that the browser and the server both need: the options, the
 * shot plan, timings and gem estimates. The server validates against these same lists.
 */
export const FORMATS = [
  { id: "16:9", label: "Wide", hint: "16:9" },
  { id: "9:16", label: "Vertical", hint: "9:16" },
] as const;

export const LANGUAGES = [
  { id: "en", label: "English", name: "English" },
  { id: "ja", label: "日本語", name: "Japanese" },
  { id: "ko", label: "한국어", name: "Korean" },
  { id: "es", label: "Español", name: "Spanish" },
  { id: "fr", label: "Français", name: "French" },
] as const;

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * Models that render a whole multi-shot film from keyframes. The first resolution is the
 * default. `gems` is the price per second at each resolution, measured on 2026-12-18 from
 * what Mage charged (Seedance at 720p is assumed equal to Cherry 2 Pro, as it is at 1080p).
 */
export const FILM_MODELS = [
  {
    id: "cherry-2-pro",
    label: "Cherry 2 Pro",
    hint: "Best quality",
    architecture: "cherry",
    resolutions: ["1080p", "720p"],
    durations: [4, 5, 8, 10, 15, 20, 25, 30],
    gems: { "1080p": 854, "720p": 347 } as Record<string, number>,
  },
  {
    id: "magi-2",
    label: "Magi 2",
    hint: "1080p at about a seventh of the cost",
    architecture: "magi",
    resolutions: ["1080p"],
    durations: range(4, 30),
    gems: { "1080p": 120 } as Record<string, number>,
  },
  {
    id: "cherry-2",
    label: "Cherry 2",
    hint: "Faster, 720p",
    architecture: "cherry",
    resolutions: ["720p", "480p"],
    durations: [4, 5, 8, 10, 15, 20, 25, 30],
    gems: { "720p": 225, "480p": 105 } as Record<string, number>,
  },
  {
    id: "seedance-2.5",
    label: "Seedance 2.5",
    hint: "Same generation as Cherry 2 Pro, stricter content filter",
    architecture: "seedance",
    resolutions: ["1080p", "720p"],
    durations: [4, 5, 8, 10, 15, 20, 25, 30],
    gems: { "1080p": 854, "720p": 347 } as Record<string, number>,
  },
] as const;

/** The Mage `model_id` for each film model. */
export const FILM_MODEL_IDS: Record<string, string> = {
  "cherry-2-pro": "cherry-2-pro",
  "magi-2": "magi-2.0",
  "cherry-2": "cherry-2",
  "seedance-2.5": "seedance-2.5",
};

export const filmModel = (id: string) => FILM_MODELS.find((m) => m.id === id) ?? FILM_MODELS[0];

export const FilmOptionsSchema = z
  .object({
    format: z.enum(["16:9", "9:16"]),
    language: z.enum(["en", "ja", "ko", "es", "fr"]),
    model: z.enum(["cherry-2-pro", "magi-2", "cherry-2", "seedance-2.5"]),
    resolution: z.string().max(8),
    takes: z.union([z.literal(1), z.literal(2)]).default(1),
  })
  .refine((o) => (filmModel(o.model).resolutions as readonly string[]).includes(o.resolution));
export type FilmOptions = z.infer<typeof FilmOptionsSchema>;

export const DEFAULT_FILM_OPTIONS: FilmOptions = {
  format: "16:9",
  language: "en",
  model: "cherry-2-pro",
  resolution: "1080p",
  takes: 1,
};

export const languageName = (id: string) => LANGUAGES.find((l) => l.id === id)?.name ?? "English";

/**
 * The shot plan: how each keyframe is animated. The director writes it, the user can edit
 * it, and code turns it into the video prompt.
 */
export const PlanSchema = z.object({
  shots: z
    .array(
      z.object({
        seconds: z.number().positive().max(60),
        camera: z.string().max(300),
        action: z.string().max(700),
        moving: z.string().max(700),
        line: z.object({ speaker: z.string().max(60), tone: z.string().max(120), text: z.string().max(300) }).nullish(),
      }),
    )
    .min(1)
    .max(8),
  sound: z.string().max(500),
  fallback: z.boolean().optional(),
  concerns: z
    .array(
      z.object({
        shot: z.number().int().min(1).max(8),
        problem: z.string().max(250),
        fix: z.string().max(350),
      }),
    )
    .max(8)
    .optional(),
});
export type Plan = z.infer<typeof PlanSchema>;
export type Shot = Plan["shots"][number];

/** About three seconds a shot, snapped to a length the model accepts. */
export function filmSeconds(shots: number, modelId: string) {
  const target = shots * 3;
  return filmModel(modelId).durations.reduce((best, d) => (Math.abs(d - target) < Math.abs(best - target) ? d : best));
}

/**
 * When each shot starts and ends. The plan gives relative lengths; this scales them to the
 * clip on half-second beats, with the last shot taking what is left, so they always add up.
 */
export function shotTimes(plan: Plan, seconds: number) {
  const total = plan.shots.reduce((sum, shot) => sum + Math.max(shot.seconds, 0.5), 0);
  let clock = 0,
    weight = 0;
  return plan.shots.map((shot, index) => {
    const from = clock;
    weight += Math.max(shot.seconds, 0.5);
    const exact = (weight / total) * seconds;
    const latest = seconds - (plan.shots.length - index - 1) * 0.5;
    clock = index === plan.shots.length - 1 ? seconds : Math.max(from + 0.5, Math.min(latest, Math.round(exact * 2) / 2));
    return { from, to: clock };
  });
}

/** Gem prices of the image steps, as charged by Mage on 2026-12-18. */
export const GEMS = { page: 161, edit: 180, sheet: 76, keyframe: 76 };

/** What a film will cost: keyframes still to paint, plus every take of the animation. */
export function estimateFilm(options: FilmOptions, shots: number, keyframesToPaint: number) {
  const seconds = filmSeconds(shots, options.model);
  const rate = filmModel(options.model).gems[options.resolution] ?? 0;
  return keyframesToPaint * GEMS.keyframe + seconds * rate * options.takes;
}

/** "13,200" for prices, rounded to the nearest hundred above a thousand so estimates read as estimates. */
export const gems = (n: number) => (n >= 1000 ? Math.round(n / 100) * 100 : Math.round(n)).toLocaleString("en-US");

/** One timeline for playback, the reviewer and share links. */
export function panelStarts(plan: Plan | undefined, seconds: number, count: number) {
  return plan && plan.shots.length === count
    ? shotTimes(plan, seconds).map((t) => t.from)
    : Array.from({ length: count }, (_, i) => (i * seconds) / count);
}

export function intervals(starts: number[], seconds: number) {
  return starts.map((from, i) => ({ from, to: starts[i + 1] ?? seconds }));
}
