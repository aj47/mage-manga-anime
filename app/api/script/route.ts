import { z } from "zod";
import { writeScript } from "@/lib/director";
import { handler } from "@/lib/http";
import { StyleSchema } from "@/lib/styles";

export const maxDuration = 120;

/** Idea in, one-page script out. Characters the user designed up front lead the cast. */
export const POST = handler(
  z.object({
    idea: z.string().trim().min(3).max(600),
    style: StyleSchema,
    cast: z.array(z.object({ name: z.string().trim().min(1).max(40), look: z.string().max(800) })).max(3).default([]),
  }),
  async ({ idea, style, cast }) => ({ script: await writeScript(idea, style, cast) }),
);
