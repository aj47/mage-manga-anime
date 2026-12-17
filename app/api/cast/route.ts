import { z } from "zod";
import { describeCharacter } from "@/lib/director";
import { handler } from "@/lib/http";
import { submit } from "@/lib/mage";
import { keyframeModel } from "@/lib/models";
import { sheetPrompt } from "@/lib/prompts";

export const maxDuration = 60;

/**
 * Starts a character design sheet. With an uploaded picture (a data URL, already shrunk in
 * the browser), the look is first written from the picture, so the script, the page and
 * the film all describe the same character the sheet shows.
 */
export const POST = handler(
  z.object({
    name: z.string().trim().min(1).max(40),
    look: z.string().max(800),
    image: z
      .string()
      .max(4_000_000)
      .regex(/^data:image\/(jpeg|png|webp);base64,/)
      .optional(),
  }),
  async ({ name, look, image }) => {
    const written = image ? (await describeCharacter(image)).slice(0, 800) : look;
    const model = keyframeModel();
    const job = await submit("image", model.architecture, {
      ...model.params,
      aspect_ratio: "16:9",
      prompt: sheetPrompt(name, written, Boolean(image)),
      ...(image ? { image } : {}),
    });
    return { requestId: job.id, look: written };
  },
);
