import { z } from "zod";
import { writeFilmPrompt } from "@/lib/director";
import { FilmOptionsSchema, languageName } from "@/lib/film";
import { handler } from "@/lib/http";
import { submit } from "@/lib/mage";
import { VIDEO_MODELS, filmSeconds } from "@/lib/models";
import { ScriptSchema } from "@/lib/types";

export const maxDuration = 120;

/**
 * Starts the anime film. The director reads the lettered page, which stays the source of
 * truth after edits, and the keyframes, and plans every shot. One multi-shot generation then renders
 * every shot in a single clip, with the keyframes as its reference images, so characters,
 * colour and sound stay consistent and nothing has to be stitched.
 */
export const POST = handler(
  z.object({
    script: ScriptSchema,
    style: z.string().max(20),
    pageUrl: z.string().max(600),
    keyframes: z.array(z.string().max(600)).min(1).max(8),
    options: FilmOptionsSchema,
  }),
  async ({ script, style, pageUrl, keyframes, options }) => {
    const model = VIDEO_MODELS[options.model];
    const seconds = filmSeconds(script.panels.length, model);
    const prompt = await writeFilmPrompt(script, style, pageUrl, keyframes, seconds, languageName(options.language));
    const job = await submit("video", model.architecture, {
      ...model.params,
      aspect_ratio: options.format,
      resolution: options.resolution,
      duration: String(seconds),
      prompt,
      image: keyframes[0],
      additional_images: keyframes.slice(1),
    });
    return { requestId: job.id, seconds };
  },
);
