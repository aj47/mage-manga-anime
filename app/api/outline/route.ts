import { z } from "zod";
import { planStory } from "@/lib/director";
import { handler } from "@/lib/http";
import { IDEA_MAX, MAX_PAGES } from "@/lib/series";
import { CharacterSchema } from "@/lib/types";

export const maxDuration = 120;

/** A story in, what happens on each of its pages out. Each page is then written from its own beat. */
export const POST = handler(
  z.object({
    idea: z.string().trim().min(3).max(IDEA_MAX),
    pages: z.number().int().min(2).max(MAX_PAGES),
    cast: z.array(CharacterSchema).max(4).default([]),
  }),
  async ({ idea, pages, cast }) => ({ beats: await planStory(idea, pages, cast) }),
);
