import { z } from "zod";
import { handler } from "@/lib/http";
import { submit } from "@/lib/mage";
import { pageModel } from "@/lib/models";
import { editPrompt, pagePrompt } from "@/lib/prompts";
import { ScriptSchema } from "@/lib/types";

/**
 * Starts a manga page. With `edit`, the current page goes in as the image input and only
 * the instruction changes; without it, the page is drawn fresh from the script.
 * Returns a request id at once; the browser polls /api/jobs/{id}.
 */
export const POST = handler(
  z.object({
    script: ScriptSchema,
    style: z.string().max(20),
    edit: z.object({ imageUrl: z.string().max(600), instruction: z.string().trim().min(2).max(400) }).optional(),
  }),
  async ({ script, style, edit }) => {
    const model = pageModel();
    const job = await submit("image", model.architecture, {
      ...model.params,
      prompt: edit ? editPrompt(edit.instruction) : pagePrompt(script, style),
      ...(edit ? { image: edit.imageUrl } : {}),
    });
    return { requestId: job.id };
  },
);
