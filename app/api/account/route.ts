import { fail } from "@/lib/http";
import { isMock } from "@/lib/mage";

/** The gem balance, shown in the header so the cost of each step has a context. */
export async function GET() {
  if (isMock) return Response.json({ gems: null });
  try {
    const res = await fetch("https://api.mage.space/v1/account", {
      headers: { Authorization: `Bearer ${process.env.MAGE_API_KEY}` },
      cache: "no-store",
    });
    const body = await res.json();
    return Response.json({ gems: body?.gems?.balance ?? null }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return fail(502, "upstream_error", "Could not read the balance.");
  }
}
