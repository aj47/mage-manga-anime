import { GEMS } from "@/lib/film";
import { z } from "zod";
import { handler } from "@/lib/http";
import { submit } from "@/lib/mage";
import { pageModel } from "@/lib/models";
import { editPrompt, pagePrompt } from "@/lib/prompts";
import { ScriptSchema } from "@/lib/types";

const Designed = z.array(z.object({ name: z.string().max(40), url: z.string().max(600) })).max(4);

/**
 * Starts a manga page. With `edit`, the current page goes in as the image input and only
 * the instruction changes; without it, the page is drawn fresh from the script, with any
 * character design sheets attached as references.
 * Returns a request id at once; the browser polls /api/jobs/{id}.
 */
export const POST = handler(
  z.object({
    operation: z.string().uuid(),
    script: ScriptSchema,
    style: z.string().max(20),
    sheets: Designed.default([]),
    edit: z.object({ imageUrl: z.string().max(600), instruction: z.string().trim().min(2).max(600) }).optional(),
  }),
  async ({ operation, script, style, sheets, edit }) => {
    const model = pageModel();
    const references = edit
      ? { image: edit.imageUrl }
      : sheets.length
        ? { image: sheets[0].url, additional_images: sheets.slice(1).map((s) => s.url) }
        : {};
    const job = await submit(
      "image",
      model.architecture,
      {
        ...model.params,
        prompt: edit
          ? editPrompt(edit.instruction)
          : pagePrompt(
              script,
              style,
              sheets.map((s) => s.name),
            ),
        ...references,
      },
      operation,
      edit ? GEMS.edit : GEMS.page,
    );
    return { requestId: job.id };
  },
);
