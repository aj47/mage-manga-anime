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
    /** The page is still a storyboard: rewrite it whatever the note is about. */
    rewrite: z.boolean().default(false),
  }),
  async ({ script, instruction, previous, rewrite }) => reviseScript(script, instruction, previous, rewrite),
);
