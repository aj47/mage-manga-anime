import { LAYOUTS } from "@/lib/styles";

/** A stand-in manga page for MAGE_MOCK=1, so the UI can be built and tested without gems. */
export async function GET(request: Request) {
  const seed = Number(new URL(request.url).searchParams.get("seed") ?? 0);
  const count = 4 + (seed % 3);
  const W = 1024, H = 1536, M = 44, G = 16;
  const cw = (W - 2 * M) / 6, rh = (H - 2 * M) / 6;
  const panels = LAYOUTS[count]
    .map(([c1, c2, r1, r2], i) => {
      const x = M + (c1 - 1) * cw + G / 2, y = M + (r1 - 1) * rh + G / 2;
      const w = (c2 - c1) * cw - G, h = (r2 - r1) * rh - G;
      const tone = ["url(#dots)", "url(#lines)", "#e9e5da"][(i + seed) % 3];
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${tone}" stroke="#111" stroke-width="5"/>
<text x="${x + w / 2}" y="${y + h / 2 + 14}" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="40" fill="#111">PANEL ${i + 1}</text>`;
    })
    .join("\n");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<defs>
<pattern id="dots" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="#f4f1ea"/><circle cx="6" cy="6" r="2.2" fill="#111" opacity=".35"/></pattern>
<pattern id="lines" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="10" height="10" fill="#f4f1ea"/><rect width="2" height="10" fill="#111" opacity=".3"/></pattern>
</defs>
<rect width="${W}" height="${H}" fill="#f4f1ea"/>
${panels}
<text x="${W - M}" y="${H - 14}" text-anchor="end" font-family="Arial, sans-serif" font-size="18" fill="#111" opacity=".6">mock page ${seed}</text>
</svg>`;
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=31536000, immutable" } });
}
