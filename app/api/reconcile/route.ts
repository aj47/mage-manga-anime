import { z } from "zod";
import { handler } from "@/lib/http";
import { readEdit } from "@/lib/director";
import { ScriptSchema } from "@/lib/types";

export const maxDuration = 120;
export const POST = handler(
  z.object({
    script: ScriptSchema,
    before: z.string().max(600),
    after: z.string().max(600),
    instruction: z.string().max(600),
  }),
  async (input) => readEdit(input),
);
