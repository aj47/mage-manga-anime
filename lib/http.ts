import { BudgetError, previewOnly } from "./budget";
import { z } from "zod";
import { MageError, asUser, explain } from "./mage";
import { sessionOf, type Session } from "./session";
import { LibraryError } from "./library";

/**
 * Optional shared access code. The demo spends real gems on every generation, so a public
 * link can be closed to anyone who was not given the code. Unset means open.
 */
export function locked(request: Request) {
  const code = process.env.ACCESS_CODE;
  return code ? request.headers.get("x-access-code") !== code : Boolean(process.env.VERCEL && process.env.MAGE_MOCK !== "1");
}

export function fail(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

function failure(error: unknown) {
  if (error instanceof BudgetError) return fail(409, "allowance", error.message);
  if (error instanceof MageError) return fail(error.status, error.code, explain(error));
  if (error instanceof LibraryError) return fail(503, "library", error.message);
  console.error(error);
  return fail(502, "upstream_error", "Something went wrong upstream. Try again.");
}

/**
 * Shared wrapper: access check, body validation, and one place where errors become JSON.
 * A person who connected their own Mage account needs no access code: every Mage call in
 * `run` is made on their key and spends their gems, not the demo's.
 */
export function handler<T extends z.ZodType>(schema: T, run: (input: z.infer<T>) => Promise<unknown>) {
  return async (request: Request) => {
    const session = sessionOf(request);
    if (!session) {
      if (previewOnly()) return fail(401, "connect", "Connect your Mage account to create. Generations use your own gems.");
      if (locked(request)) return fail(401, "locked", "Enter the access code to generate.");
    }
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail(400, "invalid_request", "That request was not understood.");
    const go = async () => {
      try {
        return Response.json(await run(parsed.data));
      } catch (error) {
        return failure(error);
      }
    };
    return session ? asUser(session.key, go) : go();
  };
}

/** For routes that only make sense with a connected account: the library and saved characters. */
export function signedIn(run: (session: Session, request: Request) => Promise<Response | unknown>) {
  return async (request: Request) => {
    const session = sessionOf(request);
    if (!session) return fail(401, "signed_out", "Connect your Mage account first.");
    return asUser(session.key, async () => {
      try {
        const result = await run(session, request);
        return result instanceof Response ? result : Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
      } catch (error) {
        return failure(error);
      }
    });
  };
}
