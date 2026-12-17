import { z } from "zod";
import { MageError, explain } from "./mage";

/**
 * Optional shared access code. The demo spends real gems on every generation, so a public
 * link can be closed to anyone who was not given the code. Unset means open.
 */
export function locked(request: Request) {
  const code = process.env.ACCESS_CODE;
  return Boolean(code) && request.headers.get("x-access-code") !== code;
}

export function fail(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

/** Shared wrapper: access check, body validation, and one place where errors become JSON. */
export function handler<T extends z.ZodType>(schema: T, run: (input: z.infer<T>) => Promise<unknown>) {
  return async (request: Request) => {
    if (locked(request)) return fail(401, "locked", "Enter the access code to generate.");
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail(400, "invalid_request", "That request was not understood.");
    try {
      return Response.json(await run(parsed.data));
    } catch (error) {
      if (error instanceof MageError) return fail(error.status, error.code, explain(error));
      console.error(error);
      return fail(502, "upstream_error", "Something went wrong upstream. Try again.");
    }
  };
}
