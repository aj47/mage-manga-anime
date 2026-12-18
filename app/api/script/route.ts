import { z } from "zod";
import { writeScript } from "@/lib/director";
import { handler } from "@/lib/http";
import { StyleSchema } from "@/lib/styles";

export const maxDuration = 120;

/**
 * Idea in, one-page script out. Characters the user designed up front, or carried over from
 * an earlier scene, lead the cast. With `previous`, the page continues an ongoing story.
 */
export const POST = handler(
  z.object({
    idea: z.string().trim().min(3).max(600),
    style: StyleSchema,
    cast: z
      .array(z.object({ name: z.string().trim().min(1).max(40), look: z.string().max(800), voice: z.string().max(160).optional() }))
      .max(4)
      .default([]),
    /** The story so far, when this page continues an earlier one. */
    previous: z.string().max(6000).optional(),
  }),
  async ({ idea, style, cast, previous }) => ({ script: await writeScript(idea, style, cast, previous) }),
);
