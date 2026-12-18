import { z } from "zod";
import { writePlan } from "@/lib/director";
import { FilmOptionsSchema, filmSeconds, fitLines, languageName } from "@/lib/film";
import { handler } from "@/lib/http";
import { ScriptSchema } from "@/lib/types";
import { StyleSchema } from "@/lib/styles";

export const maxDuration = 120;

/**
 * Writes the shot plan. The director reads the lettered page, which stays the source of
 * truth after edits, and the keyframes the video model will see. The plan comes back to
 * the browser, where it can be reviewed and edited before anything is rendered.
 */
export const POST = handler(
  z
    .object({
      script: ScriptSchema,
      style: StyleSchema,
      pageUrl: z.string().max(600),
      keyframes: z.array(z.string().max(600)).min(1).max(8),
      options: FilmOptionsSchema,
    })
    .refine(({ script, keyframes }) => script.panels.length === keyframes.length),
  async ({ script, style, pageUrl, keyframes, options }) => {
    const plan = await writePlan(script, style, pageUrl, keyframes, languageName(options.language));
    // The director sets relative lengths; code makes sure each spoken line has time to be said.
    return { plan: fitLines(plan, filmSeconds(plan.shots.length, options.model)) };
  },
);
