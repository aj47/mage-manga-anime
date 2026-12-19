import { z } from "zod";
import { FILM_MODEL_IDS, FilmOptionsSchema, PlanSchema, filmModel, filmSeconds, languageName } from "@/lib/film";
import { handler } from "@/lib/http";
import { submit } from "@/lib/mage";
import { renderPlan } from "@/lib/prompts";
import { StyleSchema } from "@/lib/styles";

/**
 * Starts the anime film from a shot plan. One multi-shot generation renders every shot in
 * a single clip, with the keyframes as its reference images, so characters, colour and
 * sound stay consistent and nothing has to be stitched. With two takes, the same plan is
 * submitted twice and the results differ only by chance.
 */
export const POST = handler(
  z
    .object({
      operation: z.string().uuid(),
      style: StyleSchema,
      plan: PlanSchema,
      keyframes: z.array(z.string().max(600)).min(1).max(8),
      options: FilmOptionsSchema,
      voices: z
        .array(
          z.object({
            name: z.string().max(40),
            voice: z.string().max(160),
            /** A saved voice clip on Mage, mentioned in the prompt so the character is voiced from it. */
            handle: z
              .string()
              .regex(/^[a-z][a-z0-9_-]{0,14}$/)
              .optional(),
          }),
        )
        .max(4)
        .default([]),
    })
    .refine(({ plan, keyframes }) => plan.shots.length === keyframes.length),
  async ({ operation, style, plan, keyframes, options, voices }) => {
    const model = filmModel(options.model);
    const seconds = filmSeconds(plan.shots.length, options.model);
    const prompt = renderPlan(plan, style, seconds, languageName(options.language), voices);
    const body = {
      model_id: FILM_MODEL_IDS[options.model],
      aspect_ratio: options.format,
      resolution: options.resolution,
      duration: String(seconds),
      prompt,
      image: keyframes[0],
      additional_images: keyframes.slice(1),
    };
    // One slot per HTTP request. A second take cannot hide an accepted sibling.
    const job = await submit("video", model.architecture, body, operation, seconds * model.gems[options.resolution]);
    return { requestId: job.id, seconds };
  },
);
