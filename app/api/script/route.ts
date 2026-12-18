import { z } from "zod";
import { writeScript } from "@/lib/director";
import { handler } from "@/lib/http";
import { IDEA_MAX, MAX_PAGES } from "@/lib/series";
import { StyleSchema } from "@/lib/styles";
import { CharacterSchema } from "@/lib/types";

export const maxDuration = 120;

/**
 * Idea in, one-page script out. Characters the user made up front, or carried over from an
 * earlier scene, lead the cast. With `previous`, the page continues an ongoing story, and
 * with `plan` it is one page of a story planned ahead.
 */
export const POST = handler(
  z.object({
    idea: z.string().trim().min(3).max(IDEA_MAX),
    style: StyleSchema,
    cast: z.array(CharacterSchema.extend({ name: z.string().trim().min(1).max(40) })).max(4).default([]),
    /** The story so far, when this page continues an earlier one. */
    previous: z.string().max(6000).optional(),
    plan: z
      .object({
        idea: z.string().max(IDEA_MAX),
        beats: z.array(z.string().max(600)).min(2).max(MAX_PAGES),
        page: z.number().int().min(1).max(MAX_PAGES),
      })
      .refine((plan) => plan.page <= plan.beats.length)
      .optional(),
  }),
  async ({ idea, style, cast, previous, plan }) => ({ script: await writeScript(idea, style, cast, previous, plan) }),
);
