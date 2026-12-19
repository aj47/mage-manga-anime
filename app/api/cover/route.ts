import { z } from "zod";
import { coverBrief } from "@/lib/director";
import { GEMS } from "@/lib/film";
import { handler } from "@/lib/http";
import { submit } from "@/lib/mage";
import { pageModel } from "@/lib/models";
import { coverPrompt } from "@/lib/prompts";
import { MAX_PAGES } from "@/lib/series";
import { StyleSchema } from "@/lib/styles";
import { CharacterSchema } from "@/lib/types";

export const maxDuration = 120;

/**
 * Starts the cover of a whole manga. The director names it, unless the author did, and
 * briefs one illustration from its pages. The page model draws it with the title lettered
 * on, from the same design sheets and style picture the pages were drawn from.
 */
export const POST = handler(
  z.object({
    operation: z.string().uuid(),
    title: z.string().max(60).optional(),
    pages: z.array(z.object({ title: z.string().max(80), logline: z.string().max(400) })).min(1).max(MAX_PAGES * 4),
    cast: z.array(CharacterSchema).min(1).max(4),
    style: StyleSchema,
    sheets: z.array(z.object({ name: z.string().max(40), url: z.string().max(600) })).max(4).default([]),
    styleImage: z
      .string()
      .max(1_500_000)
      .regex(/^data:image\/jpeg;base64,/)
      .optional(),
  }),
  async ({ operation, title, pages, cast, style, sheets, styleImage }) => {
    const brief = await coverBrief(pages, cast, title);
    const model = pageModel();
    const attached = [...sheets.map((sheet) => sheet.url), ...(styleImage ? [styleImage] : [])];
    const job = await submit(
      "image",
      model.architecture,
      {
        ...model.params,
        prompt: coverPrompt(brief.title, brief.image, cast, style, sheets.map((sheet) => sheet.name), Boolean(styleImage)),
        ...(attached.length ? { image: attached[0], additional_images: attached.slice(1) } : {}),
      },
      operation,
      styleImage ? GEMS.styled : GEMS.page,
    );
    return { requestId: job.id, title: brief.title };
  },
);
