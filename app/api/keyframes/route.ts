import { GEMS } from "@/lib/film";
import { z } from "zod";
import { handler } from "@/lib/http";
import { submit } from "@/lib/mage";
import { keyframeModel } from "@/lib/models";
import { keyframePrompt } from "@/lib/prompts";
import { ScriptSchema } from "@/lib/types";
import { StyleSchema } from "@/lib/styles";

/**
 * Starts the keyframes: each panel of the page redrawn as a clean anime frame, with no
 * lettering. A video model animates what it is shown. From inked manga art it slides the
 * drawing around like a cut-out; from cel-shaded frames it animates like anime.
 * Each panel has its own operation ID, so only the failed panel needs to be retried.
 */
export const POST = handler(
  z
    .object({
      operation: z.string().uuid(),
      script: ScriptSchema,
      style: StyleSchema,
      pageUrl: z.string().max(600),
      format: z.enum(["16:9", "9:16"]),
      sheets: z
        .array(z.object({ name: z.string().max(40), url: z.string().max(600) }))
        .max(4)
        .default([]),
      index: z.number().int().min(0).max(5),
      correction: z.string().max(600).optional(),
    })
    .refine((body) => body.index < body.script.panels.length),
  async ({ operation, script, style, pageUrl, format, sheets, index, correction }) => {
    const model = keyframeModel();
    const prompt = keyframePrompt(
      script,
      style,
      index,
      format,
      sheets.map((s) => s.name),
    );
    const job = await submit(
      "image",
      model.architecture,
      {
        ...model.params,
        aspect_ratio: format,
        image: pageUrl,
        prompt: prompt + (correction ? "\nDirection for this frame, overriding earlier staging: " + correction : ""),
        ...(sheets.length ? { additional_images: sheets.map((s) => s.url) } : {}),
      },
      operation,
      GEMS.keyframe,
      index + 1,
    );
    return { requestId: job.id };
  },
);
