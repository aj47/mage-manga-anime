import { z } from "zod";
import { writeFilmPrompt } from "@/lib/director";
import { handler } from "@/lib/http";
import { submit } from "@/lib/mage";
import { filmSeconds, videoModel } from "@/lib/models";
import { ScriptSchema } from "@/lib/types";

export const maxDuration = 120;

/**
 * Starts the anime clip. The director reads the lettered page, which stays the source of
 * truth after edits, and writes the shot list. One reference-to-video generation then
 * renders every shot in a single clip from the colour key (`referenceUrl`), so characters,
 * colour and sound stay consistent without stitching.
 */
export const POST = handler(
  z.object({
    script: ScriptSchema,
    style: z.string().max(20),
    pageUrl: z.string().max(600),
    referenceUrl: z.string().max(600),
  }),
  async ({ script, style, pageUrl, referenceUrl }) => {
    const model = videoModel();
    const seconds = filmSeconds(script.panels.length, model);
    const prompt = await writeFilmPrompt(script, style, pageUrl, seconds);
    const job = await submit("video", model.architecture, {
      ...model.params,
      prompt,
      duration: String(seconds),
      image: referenceUrl,
    });
    return { requestId: job.id, seconds };
  },
);
