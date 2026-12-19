import { z } from "zod";
import { GEMS } from "@/lib/film";
import { handler } from "@/lib/http";
import { saveVoice, submit } from "@/lib/mage";
import { voicePrompt } from "@/lib/prompts";

export const maxDuration = 60;

/**
 * A character's voice, to hear before a film is made. Without `keep`, starts a five-second
 * sample of the character saying a line, from the description of how they sound. With
 * `keep`, saves a finished sample on Mage so films can voice the character from it.
 */
export const POST = handler(
  z.union([
    z.object({
      operation: z.string().uuid(),
      name: z.string().trim().min(1).max(40),
      voice: z.string().trim().min(2).max(160),
      personality: z.string().max(200).optional(),
      line: z.string().trim().min(2).max(200),
    }),
    z.object({
      name: z.string().trim().min(1).max(40),
      keep: z.string().max(600).regex(/^https:\/\/([a-z0-9-]+\.)*mage\.space\//),
      replace: z.string().max(80).optional(),
    }),
  ]),
  async (input) => {
    if ("keep" in input) return saveVoice(input.name, input.keep, input.replace);
    const job = await submit(
      "audio",
      "seed_audio",
      { model_id: "seed-audio-1.5", duration: "5", prompt: voicePrompt(input.name, input.voice, input.line, input.personality) },
      input.operation,
      GEMS.voice,
    );
    return { requestId: job.id };
  },
);
