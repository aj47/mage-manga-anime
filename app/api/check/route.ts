import { z } from "zod";
import { reviewFilm, transcribe } from "@/lib/director";
import { PlanSchema } from "@/lib/film";
import { handler } from "@/lib/http";
import { missingLines } from "@/lib/lines";

export const maxDuration = 180;

/**
 * Checks a finished take two ways. It listens: the audio is transcribed and compared with
 * the lines the plan asked for, since a film can silently drop one. And it looks: frame
 * strips sampled in the browser, one per shot, are shown to a vision model with a short
 * list of the mistakes AI video makes, such as something travelling the wrong way.
 */
export const POST = handler(
  z.object({
    filmUrl: z.string().max(600),
    plan: PlanSchema,
    /** False when the film is not in English: the transcript cannot be compared with the lines. */
    listen: z.boolean(),
    strips: z.array(z.string().max(900_000).regex(/^data:image\/jpeg;base64,/)).max(8),
  }),
  async ({ filmUrl, plan, listen, strips }) => {
    const lines = plan.shots.flatMap((shot) => (shot.line?.text.trim() ? [shot.line.text.trim()] : []));
    const hosted = /^https:\/\/[\w.-]*mage\.space\//.test(filmUrl);
    const [transcript, issues] = await Promise.all([
      listen && hosted && lines.length ? transcribe(filmUrl) : null,
      strips.length ? reviewFilm(plan, strips) : [],
    ]);
    return { missing: transcript === null ? [] : missingLines(lines, transcript), issues };
  },
);
