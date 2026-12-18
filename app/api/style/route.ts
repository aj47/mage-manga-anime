import { z } from "zod";
import { describeStyle } from "@/lib/director";
import { handler } from "@/lib/http";

export const maxDuration = 60;

/**
 * Reads a drawing style off an uploaded picture (a data URL, already shrunk in the browser)
 * and returns it as the two art directions a preset style has. Costs no gems.
 */
export const POST = handler(
  z.object({
    image: z
      .string()
      .max(1_500_000)
      .regex(/^data:image\/jpeg;base64,/),
  }),
  ({ image }) => describeStyle(image),
);
