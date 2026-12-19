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
 * default. `gems` is the price per second at each resolution, measured from what Mage charged
 * (Seedance 2.5 at 720p is assumed equal to Cherry 2 Pro, as it is at 1080p).
 *
 * Muse Video 2 is the default since 2026-12-19. On the same keyframes and shot plan it moved
 * the most of five models, voiced every line, and cost 1,800 gems for 15 s against 5,198 for
 * Cherry 2 Pro at 720p (bakeoff/out/film-screen). It leads both video arenas. It renders 720p only.
 */
export const FILM_MODELS = [
  {
    id: "muse-video-2",
    /** Typical minutes to render 15 seconds, as measured in the bake-offs. */
    minutes: 2,
    label: "Muse Video 2",
    hint: "Most lifelike motion, 720p",
    architecture: "muse_video",
    resolutions: ["720p"],
    durations: range(4, 30),
    gems: { "720p": 120 } as Record<string, number>,
  },
  {
    id: "cherry-2-pro",
    minutes: 5,
    label: "Cherry 2 Pro",
    hint: "1080p, about seven times the cost",
    architecture: "cherry",
    resolutions: ["1080p", "720p"],
    durations: [4, 5, 8, 10, 15, 20, 25, 30],
    gems: { "1080p": 854, "720p": 347 } as Record<string, number>,
  },
  {
    id: "magi-2",
    minutes: 4,
    label: "Magi 2",
    hint: "1080p at about a seventh of the cost",
    architecture: "magi",
    resolutions: ["1080p"],
    durations: range(4, 30),
    gems: { "1080p": 120 } as Record<string, number>,
  },
  {
    id: "cherry-2",
    minutes: 2,
    label: "Cherry 2",
    hint: "Faster, 720p",
    architecture: "cherry",
    resolutions: ["720p", "480p"],
    durations: [4, 5, 8, 10, 15, 20, 25, 30],
    gems: { "720p": 225, "480p": 105 } as Record<string, number>,
  },
  {
    id: "seedance-2.5",
    minutes: 5,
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
  "muse-video-2": "muse-video-2.0",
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
    model: z.enum(["muse-video-2", "cherry-2-pro", "magi-2", "cherry-2", "seedance-2.5"]),
    resolution: z.string().max(8),
    takes: z.union([z.literal(1), z.literal(2)]).default(1),
    /**
     * Stop on the still preview when the director flags a shot, instead of rendering. Off
     * unless the user turns it on: asking for a film makes a film.
     */
    pause: z.boolean().optional(),
  })
  .refine((o) => (filmModel(o.model).resolutions as readonly string[]).includes(o.resolution));
export type FilmOptions = z.infer<typeof FilmOptionsSchema>;

export const DEFAULT_FILM_OPTIONS: FilmOptions = {
  format: "16:9",
  language: "en",
  model: "muse-video-2",
  resolution: "720p",
  takes: 1,
};

/**
 * The cheap pass before the final render: Cherry 2 at 480p, the fastest to come back. It is
 * only offered when it costs well under the final (see `draftSaves`): a Muse Video 2 final
 * costs about what this draft does, so there it would only add a step.
 */
export const DRAFT = { model: "cherry-2", resolution: "480p" } as const;
export const draftOptions = (options: FilmOptions): FilmOptions => ({ ...options, ...DRAFT, takes: 1 });
export const isDraft = (options: FilmOptions) => options.model === DRAFT.model && options.resolution === DRAFT.resolution;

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

/**
 * Roughly how long a line takes to say, on the half second. In the five gallery films,
 * voiced lines ran at 2 to 2.8 words a second after a short breath, so this allows 2.5.
 * Scripts written without spaces are counted by character, which is an estimate.
 */
export function lineSeconds(text: string) {
  const line = text.trim();
  if (!line) return 0;
  const characters = line.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)?.length ?? 0;
  const words = line.match(/[\p{L}\p{N}'’]+/gu)?.length ?? 0;
  const spoken = characters > words ? characters / 5 : words / 2.5;
  return Math.round((0.6 + spoken) * 2) / 2;
}

/** Shots whose spoken line needs more time than the shot has. Shot numbers are 1-based. */
export function tightLines(plan: Plan, seconds: number) {
  const times = shotTimes(plan, seconds);
  return plan.shots.flatMap((shot, index) => {
    const need = lineSeconds(shot.line?.text ?? "");
    const has = times[index].to - times[index].from;
    return need > has ? [{ shot: index + 1, need, has }] : [];
  });
}

/**
 * Gives every spoken line the time it needs by taking half seconds from the shots with the
 * most to spare. A shot never drops below its own line, or below 1.5 seconds. Returns the
 * same plan when every line already fits, and gets as close as it can when they cannot all fit.
 */
export function fitLines(plan: Plan, seconds: number): Plan {
  const times = shotTimes(plan, seconds);
  const has = times.map((time) => time.to - time.from);
  const need = plan.shots.map((shot) => lineSeconds(shot.line?.text ?? ""));
  const floor = need.map((n) => Math.max(n, 1.5));
  let moved = false;
  for (;;) {
    const short = has.findIndex((h, i) => h < need[i]);
    if (short < 0) break;
    let donor = -1;
    has.forEach((h, i) => {
      if (i !== short && h - floor[i] >= 0.5 && (donor < 0 || h - floor[i] > has[donor] - floor[donor])) donor = i;
    });
    if (donor < 0) break;
    has[donor] -= 0.5;
    has[short] += 0.5;
    moved = true;
  }
  return moved ? { ...plan, shots: plan.shots.map((shot, i) => ({ ...shot, seconds: has[i] })) } : plan;
}

/** Gem prices of the image steps, as charged by Mage on 2026-12-18. */
/** `edit` is a Nano Banana 3 edit; `styled` a page drawn with the user's style picture attached. */
export const GEMS = { page: 161, edit: 76, styled: 180, sheet: 76, keyframe: 76, voice: 19 };

/** What a film will cost: keyframes still to paint, plus every take of the animation. */
export function estimateFilm(options: FilmOptions, shots: number, keyframesToPaint: number) {
  const seconds = filmSeconds(shots, options.model);
  const rate = filmModel(options.model).gems[options.resolution] ?? 0;
  return keyframesToPaint * GEMS.keyframe + seconds * rate * options.takes;
}

/** "about 2 minutes": how long the render step usually takes with these settings. */
export const renderWait = (options: FilmOptions) =>
  isDraft(options) ? "usually a minute or two" : `about ${filmModel(options.model).minutes} minutes`;

/** Whether a draft is worth offering: under half the price of rendering the final itself. */
export function draftSaves(options: FilmOptions, shots: number) {
  if (isDraft(options)) return false;
  return estimateFilm(draftOptions(options), shots, 0) < estimateFilm({ ...options, takes: 1 }, shots, 0) / 2;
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
