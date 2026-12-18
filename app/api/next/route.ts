import { z } from "zod";
import { suggestNext } from "@/lib/director";
import { handler } from "@/lib/http";
import { ScriptSchema } from "@/lib/types";

export const maxDuration = 60;

/** A finished page in, three ways the next page could go out. The user picks one or writes their own. */
export const POST = handler(
  z.object({
    script: ScriptSchema,
    previous: z.string().max(6000).optional(),
    avoid: z.array(z.string().max(300)).max(12).default([]),
  }),
  async ({ script, previous, avoid }) => ({ next: await suggestNext(script, previous, avoid) }),
);
