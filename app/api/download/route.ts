import { fail } from "@/lib/http";

/**
 * Streams a Mage result back with a download filename. Only Mage's own hosts are allowed,
 * so this cannot be used as an open proxy.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = (params.get("name") ?? "koma").replace(/[^\w.-]+/g, "-").slice(0, 80);
  let target: URL;
  try {
    target = new URL(params.get("url") ?? "");
  } catch {
    return fail(400, "invalid_request", "Missing url.");
  }
  if (target.protocol !== "https:" || !/(^|\.)mage\.space$/.test(target.hostname)) {
    return fail(400, "invalid_request", "Only Mage results can be downloaded.");
  }
  const upstream = await fetch(target, { cache: "no-store", redirect: "error" });
  if (!upstream.ok || !upstream.body) return fail(502, "upstream_error", "The file is no longer available.");
  const headers = new Headers({
    "Content-Type": upstream.headers.get("Content-Type") ?? "application/octet-stream",
    "Content-Disposition": `attachment; filename="${name}"`,
    "Cache-Control": "private, max-age=3600",
  });
  const length = upstream.headers.get("Content-Length");
  if (length) headers.set("Content-Length", length);
  return new Response(upstream.body, { headers });
}
