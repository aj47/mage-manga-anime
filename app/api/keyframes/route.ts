import { z } from "zod";
import { handler } from "@/lib/http";
import { submit } from "@/lib/mage";
import { keyframeModel } from "@/lib/models";
import { keyframePrompt } from "@/lib/prompts";
import { ScriptSchema } from "@/lib/types";

/**
 * Starts the keyframes: each panel of the page redrawn as a clean anime frame, with no
 * lettering. A video model animates what it is shown. From inked manga art it slides the
 * drawing around like a cut-out; from cel-shaded frames it animates like anime.
 * `panels` limits the run to some panels, so a single frame can be redone.
 */
export const POST = handler(
  z.object({
    script: ScriptSchema,
    style: z.string().max(20),
    pageUrl: z.string().max(600),
    format: z.enum(["16:9", "9:16"]),
    sheets: z.array(z.object({ name: z.string().max(40), url: z.string().max(600) })).max(4).default([]),
    panels: z.array(z.number().int().min(0).max(7)).max(8).optional(),
  }),
  async ({ script, style, pageUrl, format, sheets, panels }) => {
    const model = keyframeModel();
    const indexes = panels ?? script.panels.map((_, i) => i);
    const jobs = await Promise.all(
      indexes.map((i) =>
        submit("image", model.architecture, {
          ...model.params,
          aspect_ratio: format,
          prompt: keyframePrompt(script, style, i, format, sheets.map((s) => s.name)),
          image: pageUrl,
          ...(sheets.length ? { additional_images: sheets.map((s) => s.url) } : {}),
        }),
      ),
    );
    return { requestIds: jobs.map((job) => job.id) };
  },
);
