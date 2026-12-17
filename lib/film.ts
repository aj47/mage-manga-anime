import { z } from "zod";

/**
 * Film options, shared by the browser and the server. One click uses the defaults;
 * the options panel exposes the rest. The server validates against these same lists.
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

/** Models that render a whole multi-shot film from keyframes. The first resolution is the default. */
export const FILM_MODELS = [
  { id: "cherry-2-pro", label: "Cherry 2 Pro", hint: "Best quality", resolutions: ["1080p", "720p"] },
  { id: "cherry-2", label: "Cherry 2", hint: "Faster, about a third of the cost", resolutions: ["720p", "480p"] },
  { id: "seedance-2.5", label: "Seedance 2.5", hint: "Same generation, stricter content filter", resolutions: ["1080p", "720p"] },
] as const;

export const FilmOptionsSchema = z
  .object({
    format: z.enum(["16:9", "9:16"]),
    language: z.enum(["en", "ja", "ko", "es", "fr"]),
    model: z.enum(["cherry-2-pro", "cherry-2", "seedance-2.5"]),
    resolution: z.string().max(8),
  })
  .refine((o) => (FILM_MODELS.find((m) => m.id === o.model)!.resolutions as readonly string[]).includes(o.resolution));
export type FilmOptions = z.infer<typeof FilmOptionsSchema>;

export const DEFAULT_FILM_OPTIONS: FilmOptions = {
  format: "16:9",
  language: "en",
  model: "cherry-2-pro",
  resolution: "1080p",
};

export const languageName = (id: string) => LANGUAGES.find((l) => l.id === id)?.name ?? "English";
