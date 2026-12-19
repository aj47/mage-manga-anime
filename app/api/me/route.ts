import { connection } from "next/server";
import { z } from "zod";
import { fail } from "@/lib/http";
import { libraryAvailable } from "@/lib/library";
import { MageError, asUser, balance, isMock } from "@/lib/mage";
import { canConnect, clearedCookie, sessionCookie, sessionOf, userIdOf } from "@/lib/session";

const headers = { "Cache-Control": "private, no-store" };

/** Whether this browser is connected to a Mage account, and that account's gems. */
export async function GET(request: Request) {
  await connection();
  const session = sessionOf(request);
  const base = { canConnect: canConnect(), library: libraryAvailable() };
  if (!session) return Response.json({ ...base, connected: false }, { headers });
  try {
    const gems = isMock ? null : await asUser(session.key, balance);
    return Response.json({ ...base, connected: true, user: session.user, gems }, { headers });
  } catch (error) {
    // A revoked key signs the browser out rather than failing every request after it.
    if (error instanceof MageError && error.status === 401)
      return Response.json({ ...base, connected: false, expired: true }, { headers: { ...headers, "Set-Cookie": clearedCookie() } });
    return Response.json({ ...base, connected: true, user: session.user, gems: null }, { headers });
  }
}

/** Connects with a Mage API key. The key is checked with Mage first and kept only in a sealed cookie. */
export async function POST(request: Request) {
  if (!canConnect()) return fail(503, "unavailable", "Connecting a Mage account is not set up on this deployment.");
  const parsed = z
    .object({ key: z.string().trim().min(10).max(200).regex(/^[\w-]+$/) })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_request", "That does not look like a Mage API key.");
  const { key } = parsed.data;
  let gems: number | null = null;
  if (!isMock) {
    try {
      gems = await asUser(key, balance);
    } catch (error) {
      if (error instanceof MageError && (error.status === 401 || error.status === 403))
        return fail(401, "invalid_key", "Mage did not accept that key. Copy it again from mage.space → API → API Keys.");
      if (error instanceof MageError && error.status === 402)
        return fail(402, "payment_required", "That Mage account needs a gem pack or plan before the API can be used.");
      return fail(502, "upstream_error", "Could not reach Mage to check the key. Try again.");
    }
  }
  return Response.json(
    { connected: true, user: userIdOf(key), gems },
    { headers: { ...headers, "Set-Cookie": sessionCookie(key) } },
  );
}

/** Disconnects this browser. The library and the saved characters stay with the account. */
export async function DELETE() {
  return Response.json({ connected: false }, { headers: { ...headers, "Set-Cookie": clearedCookie() } });
}
