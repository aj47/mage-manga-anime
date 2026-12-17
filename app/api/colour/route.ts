import { z } from "zod";
import { handler } from "@/lib/http";
import { submit } from "@/lib/mage";
import { colourModel } from "@/lib/models";
import { colourPrompt } from "@/lib/prompts";
import { ScriptSchema } from "@/lib/types";

/**
 * Starts the colour key: the finished page, colourised. The video model copies the palette
 * of its reference, so a black-and-white page would otherwise give a black-and-white film.
 */
export const POST = handler(
  z.object({ script: ScriptSchema, style: z.string().max(20), pageUrl: z.string().max(600) }),
  async ({ script, style, pageUrl }) => {
    const model = colourModel();
    const job = await submit("image", model.architecture, {
      ...model.params,
      prompt: colourPrompt(script, style),
      image: pageUrl,
    });
    return { requestId: job.id };
  },
);
