import { z } from "zod";
import { reviseScript } from "@/lib/director";
import { handler } from "@/lib/http";
import { ScriptSchema } from "@/lib/types";

export const maxDuration = 120;

/**
 * A note on a finished page in, what to do about it out: repaint the page as it is, or a
 * rewritten storyboard to draw the page again from.
 */
export const POST = handler(
  z.object({
    script: ScriptSchema,
    instruction: z.string().trim().min(2).max(600),
    previous: z.string().max(6000).optional(),
  }),
  async ({ script, instruction, previous }) => reviseScript(script, instruction, previous),
);
