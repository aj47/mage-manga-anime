import { GEMS } from "@/lib/film";
import { z } from "zod";
import { handler } from "@/lib/http";
import { submit } from "@/lib/mage";
import { editModel, pageModel } from "@/lib/models";
import { pageForEdit } from "@/lib/edit";
import { editPrompt, pagePrompt } from "@/lib/prompts";
import { ScriptSchema } from "@/lib/types";
import { StyleSchema } from "@/lib/styles";

const Designed = z.array(z.object({ name: z.string().max(40), url: z.string().max(600) })).max(4);

/**
 * Starts a manga page. With `edit`, the current page goes to the edit model, padded to exact
 * 2:3 so it can edit in place, and only the instruction changes. Without it, the page is drawn
 * fresh from the script, with any character design sheets and the user's own style picture
 * attached as references.
 * Returns a request id at once; the browser polls /api/jobs/{id}.
 */
export const POST = handler(
  z.object({
    operation: z.string().uuid(),
    script: ScriptSchema,
    style: StyleSchema,
    sheets: Designed.default([]),
    /** The user's style picture, shrunk in the browser. Sent with a fresh draw, not with an edit. */
    styleImage: z
      .string()
      .max(1_500_000)
      .regex(/^data:image\/jpeg;base64,/)
      .optional(),
    edit: z.object({ imageUrl: z.string().max(600), instruction: z.string().trim().min(2).max(600) }).optional(),
  }),
  async ({ operation, script, style, sheets, styleImage, edit }) => {
    const model = edit ? editModel() : pageModel();
    // Design sheets first, in cast order, then the style picture: the prompt names them by position.
    const attached = [...sheets.map((s) => s.url), ...(styleImage ? [styleImage] : [])];
    const references = edit
      ? { image: await pageForEdit(edit.imageUrl) }
      : attached.length
        ? { image: attached[0], additional_images: attached.slice(1) }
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
              Boolean(styleImage),
            ),
        ...references,
      },
      operation,
      // Mage charged 180 gems for a page drawn with the style picture attached (2026-12-18).
      edit ? GEMS.edit : styleImage ? GEMS.styled : GEMS.page,
    );
    return { requestId: job.id };
  },
);
