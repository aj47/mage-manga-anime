import { appearance } from "@/lib/cast";
import { GEMS } from "@/lib/film";
import { z } from "zod";
import { describeCharacter } from "@/lib/director";
import { handler } from "@/lib/http";
import { submit } from "@/lib/mage";
import { keyframeModel } from "@/lib/models";
import { sheetPrompt } from "@/lib/prompts";

export const maxDuration = 60;

/**
 * Starts a character design sheet. With an uploaded picture (a data URL, already shrunk in
 * the browser), the look and outfit are first read from the picture, so the script, the page
 * and the film all describe the character the sheet shows; anything the user typed wins over
 * what was read. With the character's earlier `sheet`, the face is kept and the rest redrawn.
 */
export const POST = handler(
  z.object({
    operation: z.string().uuid(),
    name: z.string().trim().min(1).max(40),
    look: z.string().max(800),
    outfit: z.string().max(400).default(""),
    image: z
      .string()
      .max(4_000_000)
      .regex(/^data:image\/(jpeg|png|webp);base64,/)
      .optional(),
    sheet: z
      .string()
      .max(600)
      .regex(/^https:\/\//)
      .optional(),
  }),
  async ({ operation, name, look, outfit, image, sheet }) => {
    const read = image ? await describeCharacter(image) : { look: "", outfit: "" };
    const written = { look: look.trim() || read.look, outfit: outfit.trim() || read.outfit };
    const reference = image ?? sheet;
    const model = keyframeModel();
    const job = await submit(
      "image",
      model.architecture,
      {
        ...model.params,
        aspect_ratio: "16:9",
        prompt: sheetPrompt(name, appearance(written), image ? "picture" : sheet ? "sheet" : undefined, Boolean(reference && outfit.trim())),
        ...(reference ? { image: reference } : {}),
      },
      operation,
      GEMS.sheet,
    );
    return { requestId: job.id, ...written };
  },
);
