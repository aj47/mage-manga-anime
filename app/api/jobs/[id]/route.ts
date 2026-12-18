import { fail, locked } from "@/lib/http";
import { MageError, explain, getJob } from "@/lib/mage";

/** Thin status proxy. The browser polls this because Mage's API has no CORS and no webhooks. */
export async function GET(_request: Request, ctx: RouteContext<"/api/jobs/[id]">) {
  if (locked(_request)) return fail(401, "locked", "Enter the demo code to resume.");
  const { id } = await ctx.params;
  try {
    return Response.json(await getJob(id), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof MageError) return fail(error.status, error.code, explain(error));
    return fail(502, "upstream_error", "Could not read the generation status.");
  }
}
