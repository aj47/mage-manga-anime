import { z } from "zod";
import { reviewFilm, transcribe } from "@/lib/director";
import { PlanSchema } from "@/lib/film";
import { handler } from "@/lib/http";
import { checkLines } from "@/lib/lines";
import type { Coverage } from "@/lib/types";

export const maxDuration = 180;

export const POST = handler(
  z
    .object({
      filmUrl: z.string().max(600),
      plan: PlanSchema,
      listen: z.boolean(),
      starts: z.array(z.number().min(0).max(31)).max(8),
      approximate: z.boolean(),
      strips: z
        .array(
          z
            .string()
            .max(700000)
            .regex(/^data:image\/jpeg;base64,/),
        )
        .max(8),
    })
    .refine(
      ({ starts, plan }) =>
        starts.length === plan.shots.length && starts[0] === 0 && starts.every((s, i) => !i || s > starts[i - 1]),
    ),
  async ({ filmUrl, plan, listen, strips, starts, approximate }) => {
    const lines = plan.shots.flatMap((s, i) => (s.line?.text.trim() ? [{ shot: i + 1, text: s.line.text }] : []));
    const eligible = listen && /^https:\/\/(?:[\w-]+\.)*mage\.space\//.test(filmUrl) && !!lines.length;
    const [audio, vision] = await Promise.allSettled([
      eligible ? transcribe(filmUrl) : null,
      strips.length === plan.shots.length && process.env.MAGE_MOCK !== "1" ? reviewFilm(plan, strips) : null,
    ]);
    const speech = audio.status === "fulfilled" ? audio.value : null;
    const visual: Coverage =
      vision.status === "rejected" ? "failed" : !vision.value ? "unavailable" : approximate ? "partial" : "complete";
    const dialogue: Coverage =
      audio.status === "rejected"
        ? "failed"
        : !speech
          ? "unavailable"
          : speech.segments?.length && !approximate
            ? "complete"
            : "partial";
    const suspectLines = speech ? checkLines(lines, speech, starts) : [];
    return {
      visual,
      dialogue,
      suspectLines,
      heard: speech?.text.slice(0, 1200),
      missing: [],
      issues: vision.status === "fulfilled" ? (vision.value ?? []) : [],
    };
  },
);
