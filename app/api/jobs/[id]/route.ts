import { fail, locked } from "@/lib/http";
import { MageError, asDeployment, asUser, explain, getJob } from "@/lib/mage";
import { sessionOf } from "@/lib/session";

/**
 * Thin status proxy. The browser polls this because Mage's API has no CORS and no webhooks.
 * A connected account reads its own requests. A request it cannot see may have been started
 * before it connected, on the demo's key, so that key is tried next if the access code allows.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/jobs/[id]">) {
  const session = sessionOf(request);
  const demo = !locked(request);
  if (!session && !demo) return fail(401, "locked", "Enter the demo code to resume.");
  const { id } = await ctx.params;
  const read = () => getJob(id).then((job) => Response.json(job, { headers: { "Cache-Control": "no-store" } }));
  const answer = (error: unknown) =>
    error instanceof MageError
      ? fail(error.status, error.code, explain(error))
      : fail(502, "upstream_error", "Could not read the generation status.");
  if (!session) return read().catch(answer);
  return asUser(session.key, () =>
    read().catch((error) =>
      error instanceof MageError && (error.status === 404 || error.status === 403) && demo ? asDeployment(read).catch(answer) : answer(error),
    ),
  );
}
