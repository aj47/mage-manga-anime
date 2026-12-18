import { z } from "zod";
import { FILM_MODEL_IDS, FilmOptionsSchema, PlanSchema, filmModel, filmSeconds, languageName } from "@/lib/film";
import { handler } from "@/lib/http";
import { submit } from "@/lib/mage";
import { renderPlan } from "@/lib/prompts";

/**
 * Starts the anime film from a shot plan. One multi-shot generation renders every shot in
 * a single clip, with the keyframes as its reference images, so characters, colour and
 * sound stay consistent and nothing has to be stitched. With two takes, the same plan is
 * submitted twice and the results differ only by chance.
 */
export const POST = handler(
  z.object({
    style: z.string().max(20),
    plan: PlanSchema,
    keyframes: z.array(z.string().max(600)).min(1).max(8),
    options: FilmOptionsSchema,
  }),
  async ({ style, plan, keyframes, options }) => {
    const model = filmModel(options.model);
    const seconds = filmSeconds(plan.shots.length, options.model);
    const prompt = renderPlan(plan, style, seconds, languageName(options.language));
    const body = {
      model_id: FILM_MODEL_IDS[options.model],
      aspect_ratio: options.format,
      resolution: options.resolution,
      duration: String(seconds),
      prompt,
      image: keyframes[0],
      additional_images: keyframes.slice(1),
    };
    const jobs = await Promise.all(Array.from({ length: options.takes }, () => submit("video", model.architecture, body)));
    return { requestIds: jobs.map((job) => job.id), seconds };
  },
);
