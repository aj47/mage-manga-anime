import { connection } from "next/server";
import { reserve, previewOnly } from "@/lib/budget";
import { locked } from "@/lib/http";

/** Only the remaining demo allowance is visible. Never forward account data. */
export async function GET(request: Request) {
  await connection();
  const headers = { "Cache-Control": "private, no-store" };
  if (previewOnly()) return Response.json({ viewOnly: true }, { headers });
  if (locked(request)) return Response.json({ locked: true }, { headers });
  if (process.env.MAGE_MOCK === "1") return Response.json({ mock: true }, { headers });
  try {
    return Response.json({ remaining: await reserve() }, { headers });
  } catch {
    return Response.json({ unavailable: true }, { headers });
  }
}
