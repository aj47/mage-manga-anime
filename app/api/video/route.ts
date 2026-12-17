import { z } from "zod";
import { writeFilmPrompt } from "@/lib/director";
import { handler } from "@/lib/http";
import { submit } from "@/lib/mage";
import { filmSeconds, videoModel } from "@/lib/models";
import { ScriptSchema } from "@/lib/types";

export const maxDuration = 120;

/**
 * Starts the anime clip. `pageUrl` is the film's reference: the colour key, or the page
 * itself when it is already in colour. The director first reads it and writes the shot
 * list, then one reference-to-video generation renders every shot in a single clip, so
 * characters, colour and sound stay consistent without stitching.
 */
export const POST = handler(
  z.object({ script: ScriptSchema, style: z.string().max(20), pageUrl: z.string().max(600) }),
  async ({ script, style, pageUrl }) => {
    const model = videoModel();
    const seconds = filmSeconds(script.panels.length, model);
    const prompt = await writeFilmPrompt(script, style, pageUrl, seconds);
    const job = await submit("video", model.architecture, {
      ...model.params,
      prompt,
      duration: String(seconds),
      image: pageUrl,
    });
    return { requestId: job.id, seconds };
  },
);
