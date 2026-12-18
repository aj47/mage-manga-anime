import { connection } from "next/server";
import { reserve, previewOnly } from "@/lib/budget";
import { locked } from "@/lib/http";
import { sessionOf } from "@/lib/session";

/** Only the remaining demo allowance is visible. Never forward account data. */
export async function GET(request: Request) {
  await connection();
  const headers = { "Cache-Control": "private, no-store" };
  // A connected account spends its own gems; /api/me reports them.
  if (sessionOf(request)) return Response.json({ own: true }, { headers });
  if (previewOnly()) return Response.json({ viewOnly: true }, { headers });
  if (locked(request)) return Response.json({ locked: true }, { headers });
  if (process.env.MAGE_MOCK === "1") return Response.json({ mock: true }, { headers });
  try {
    return Response.json({ remaining: await reserve() }, { headers });
  } catch {
    return Response.json({ unavailable: true }, { headers });
  }
}
