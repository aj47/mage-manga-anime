import { z } from "zod";
import { writeScript } from "@/lib/director";
import { handler } from "@/lib/http";

export const maxDuration = 120;

/** Idea in, one-page script out. */
export const POST = handler(
  z.object({ idea: z.string().trim().min(3).max(600), style: z.string().max(20) }),
  async ({ idea, style }) => ({ script: await writeScript(idea, style) }),
);
