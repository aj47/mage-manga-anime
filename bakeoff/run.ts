/**
 * Model bake-off. Runs the same script through the candidate models and writes a
 * side-by-side review page, so model choices are made from results rather than docs.
 *
 *   pnpm bakeoff balance
 *   pnpm bakeoff script "<idea>" [style]     write bakeoff/script.json with the director
 *   pnpm bakeoff pages [model...]            whole page in one image, per page model
 *   pnpm bakeoff panels                      character sheet, then one image per panel
 *   pnpm bakeoff edit <key> "<instruction>" [model]  edit an earlier page
 *   pnpm bakeoff colour <key> [model]         colourise a page as the video reference
 *   pnpm bakeoff keyframes <key> [model]      each panel redrawn as a 16:9 anime frame
 *   pnpm bakeoff film <key> [model...]       page as reference, one clip per video model
 *   pnpm bakeoff shots <panel|all> <model...>  keyframes animated as first frames, one clip per shot
 *   pnpm bakeoff multi <model...>            one multi-shot clip with all keyframes as references
 *   pnpm bakeoff report                      rebuild bakeoff/out/index.html
 *
 * Options: --seconds 10  --res draft|<token>  --max-gems 3000 (stop before a stage if the balance
 * would fall below what is left after this many gems).
 */
import fs from "node:fs";
import path from "node:path";

process.loadEnvFile(".env.local");

const OUT = "bakeoff/out";
const RESULTS = path.join(OUT, "results.json");
const SCRIPT = "bakeoff/script.json";
const BASE = "https://api.mage.space/v1";

interface Result {
  key: string;
  stage: string;
  model: string;
  file?: string;
  url?: string;
  gems?: number;
  took?: number;
  error?: string;
  prompt: string;
}

const args = process.argv.slice(2);
const flag = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : fallback;
};
const seconds = flag("seconds", "10")!;
const res = flag("res");
const maxGems = Number(flag("max-gems", "20000"));
void maxGems;
const [stage, ...rest] = args;

fs.mkdirSync(OUT, { recursive: true });
const results: Result[] = fs.existsSync(RESULTS) ? JSON.parse(fs.readFileSync(RESULTS, "utf8")) : [];
const save = () => fs.writeFileSync(RESULTS, JSON.stringify(results, null, 2));

async function mage(pathname: string, init?: RequestInit) {
  const r = await fetch(BASE + pathname, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.MAGE_API_KEY}`, "Content-Type": "application/json" },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${r.status} ${body?.error?.code}: ${body?.error?.message}${body?.error?.gems_required ? ` (needs ${body.error.gems_required} gems)` : ""}`);
  return body;
}

const balance = async () => (await mage("/account")).gems.balance as number;
let spent = 0;

/** Submits one generation, waits for it, downloads the file and records the result. */
async function run(key: string, stageName: string, model: string, architecture: string, body: Record<string, unknown>) {
  if (spent >= maxGems) {
    console.log(`skip ${key}: --max-gems ${maxGems} reached`);
    return;
  }
  const started = Date.now();
  const result: Result = { key, stage: stageName, model, prompt: String(body.prompt) };
  try {
    let request = await mage(`/${architecture}/generate`, { method: "POST", body: JSON.stringify(body) });
    result.gems = request.billing?.gems_charged;
    spent += result.gems ?? 0;
    console.log(`${key}: submitted, ${result.gems} gems`);
    let delay = 3000;
    while (!["completed", "failed", "cancelled"].includes(request.status)) {
      await new Promise((r) => setTimeout(r, delay));
      delay = Math.min(delay * 1.5, 15000);
      request = await mage(`/requests/${request.request_id}/status`);
    }
    result.took = Math.round((Date.now() - started) / 1000);
    if (request.status !== "completed") throw new Error(`${request.error?.code}: ${request.error?.message}`);
    result.url = request.result.url;
    const ext = request.result.type === "video" ? "mp4" : (new URL(result.url!).pathname.match(/\.(\w+)$/)?.[1] ?? "png");
    result.file = `${key}.${ext}`;
    fs.writeFileSync(path.join(OUT, result.file), Buffer.from(await (await fetch(result.url!)).arrayBuffer()));
    console.log(`${key}: done in ${result.took}s`);
  } catch (error) {
    result.error = String(error instanceof Error ? error.message : error);
    console.log(`${key}: FAILED ${result.error}`);
  }
  // Merge with what is on disk, so two bake-off runs at once do not overwrite each other.
  const onDisk: Result[] = fs.existsSync(RESULTS) ? JSON.parse(fs.readFileSync(RESULTS, "utf8")) : [];
  for (const r of onDisk) if (!results.some((mine) => mine.key === r.key)) results.push(r);
  const existing = results.findIndex((r) => r.key === key);
  if (existing >= 0) results[existing] = result;
  else results.push(result);
  save();
  return result;
}

function report() {
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const cards = results
    .map((r) => {
      const media = r.error
        ? `<p class="err">${esc(r.error)}</p>`
        : r.file?.endsWith(".mp4")
          ? `<video src="${r.file}" controls loop></video>`
          : `<a href="${r.file}"><img src="${r.file}" loading="lazy"></a>`;
      return `<figure><figcaption><b>${esc(r.key)}</b> · ${esc(r.model)} · ${r.gems ?? "?"} gems · ${r.took ?? "?"}s</figcaption>${media}<details><summary>prompt</summary><pre>${esc(r.prompt)}</pre></details></figure>`;
    })
    .join("\n");
  fs.writeFileSync(
    path.join(OUT, "index.html"),
    `<!doctype html><meta charset="utf-8"><title>Koma bake-off</title><style>
body{background:#0a0a0b;color:#f4f1ea;font:14px system-ui;margin:24px}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:24px;align-items:start}
figure{margin:0;background:#141416;border-radius:10px;padding:12px}figcaption{margin-bottom:8px}
img,video{width:100%;border-radius:4px;background:#000}pre{white-space:pre-wrap;color:#9a9896}.err{color:#ff4a2e}
</style><h1>Koma bake-off</h1><main>${cards}</main>`,
  );
  console.log(`wrote ${OUT}/index.html`);
}

async function main() {
  const { PAGE_MODELS, VIDEO_MODELS } = await import("../lib/models");
  const { pagePrompt, editPrompt, colourPrompt, keyframePrompt, shotPrompt, keyframeFilmPrompt } = await import("../lib/prompts");
  const { getStyle, LAYOUTS } = await import("../lib/styles");
  const loadScript = () => JSON.parse(fs.readFileSync(SCRIPT, "utf8")) as { style: string; script: import("../lib/types").Script };

  if (stage === "report") return report();
  if (stage === "script") {
    const { writeScript } = await import("../lib/director");
    const style = rest[1] ?? "shonen";
    fs.writeFileSync(SCRIPT, JSON.stringify({ idea: rest[0], style, script: await writeScript(rest[0], style) }, null, 2));
    return console.log(`wrote ${SCRIPT}`);
  }

  const before = await balance();
  console.log(`balance: ${before} gems`);
  if (stage === "balance") return;
  const { style, script } = loadScript();

  if (stage === "pages") {
    const models = rest.length ? rest : Object.keys(PAGE_MODELS);
    await Promise.all(
      models.map((m) => run(`page-${m}`, "pages", m, PAGE_MODELS[m].architecture, { ...PAGE_MODELS[m].params, prompt: pagePrompt(script, style) })),
    );
  } else if (stage === "edit") {
    const source = results.find((r) => r.key === rest[0]);
    if (!source?.url) throw new Error(`no result named ${rest[0]}`);
    const m = rest[2] ?? (PAGE_MODELS[source.model] ? source.model : "nano-banana-3");
    await run(`edit-${rest[0]}-by-${m}`, "edit", m, PAGE_MODELS[m].architecture, { ...PAGE_MODELS[m].params, prompt: editPrompt(rest[1]), image: source.url });
  } else if (stage === "colour") {
    const source = results.find((r) => r.key === rest[0]);
    if (!source?.url) throw new Error(`no result named ${rest[0]}`);
    const m = rest[1] ?? "nano-banana-3";
    await run(`colour-${rest[0]}-by-${m}`, "colour", m, PAGE_MODELS[m].architecture, { ...PAGE_MODELS[m].params, prompt: colourPrompt(script, style), image: source.url });
  } else if (stage === "keyframes") {
    // keyframes <pageKey> [model]: each panel of a page redrawn as a 16:9 anime frame.
    const source = results.find((r) => r.key === rest[0]);
    if (!source?.url) throw new Error(`no result named ${rest[0]}`);
    const m = rest[1] ?? "nano-banana-3";
    await Promise.all(
      script.panels.map((_, i) =>
        run(`kf-${m}-${i + 1}`, "keyframes", m, PAGE_MODELS[m].architecture, {
          ...PAGE_MODELS[m].params,
          aspect_ratio: "16:9",
          prompt: keyframePrompt(script, style, i),
          image: source.url,
        }),
      ),
    );
  } else if (stage === "panels") {
    const m = PAGE_MODELS["nano-banana-3"];
    const look = getStyle(style).page;
    const sheet = await run("panels-sheet", "panels", "nano-banana-3", m.architecture, {
      ...m.params,
      aspect_ratio: "16:9",
      prompt: `Character model sheet, ${look}. For each character: one full-body front view and one head close-up, side by side on a plain white background, no text.\n${script.characters.map((c) => `- ${c.name}: ${c.look}`).join("\n")}`,
    });
    if (!sheet?.url) return;
    await Promise.all(
      script.panels.map((p, i) => {
        const [c1, c2] = LAYOUTS[script.panels.length][i];
        return run(`panels-${i + 1}`, "panels", "nano-banana-3", m.architecture, {
          ...m.params,
          resolution: "1K",
          aspect_ratio: c2 - c1 === 6 ? "16:9" : c2 - c1 >= 3 ? "1:1" : "3:4",
          image: sheet.url,
          prompt: `One manga panel, ${look}. Full-bleed artwork with no border, no speech bubbles and no text. Characters drawn exactly as in the reference sheet.\nSetting: ${script.setting}\n${p.shot}: ${p.description}`,
        });
      }),
    );
  } else if (stage === "film") {
    const source = results.find((r) => r.key === rest[0]);
    if (!source?.url) throw new Error(`no result named ${rest[0]}`);
    const models = rest.length > 1 ? rest.slice(1) : ["cherry-2"];
    // The same shot list the app would write: the director reads the lettered page, even
    // when the video reference is a colour key made from it (key "colour-<page>-by-<model>").
    const lettered = results.find((r) => r.key === rest[0].replace(/^colour-(.*)-by-.*$/, "$1")) ?? source;
    const { writeFilmPrompt } = await import("../lib/director");
    const prompts = new Map<string, Promise<string>>();
    const promptFor = (length: string) =>
      prompts.get(length) ?? prompts.set(length, writeFilmPrompt(script, style, lettered.url!, Number(length))).get(length)!;
    await Promise.all(
      models.map(async (m) => {
        const v = VIDEO_MODELS[m];
        const length = v.durations.includes(Number(seconds)) ? seconds : String(v.durations.find((d) => d >= Number(seconds)) ?? v.durations.at(-1));
        const resolution = res === "draft" ? v.draft : (res ?? v.params.resolution);
        return run(`film-${rest[0]}-${m}-${length}s-${resolution}`, "film", m, v.architecture, {
          ...v.params,
          resolution,
          duration: length,
          image: source.url,
          prompt: await promptFor(length),
        });
      }),
    );
  } else if (stage === "shots") {
    // shots <panel|all> <model...>: animate keyframes as first frames, one clip per shot.
    const frames = rest[0] === "all" ? script.panels.map((_, i) => i) : [Number(rest[0]) - 1];
    const kf = flag("kf", "nano-banana-3");
    await Promise.all(
      rest.slice(1).flatMap((m) =>
        frames.map((i) => {
          const v = VIDEO_MODELS[m];
          const frame = results.find((r) => r.key === `kf-${kf}-${i + 1}`);
          if (!v?.firstFrame || !frame?.url) return console.log(`skip shot ${i + 1} on ${m}`);
          const resolution = res === "draft" ? v.draft : (res ?? v.params.resolution);
          const length = String(v.durations.find((d) => d >= Number(seconds)) ?? v.durations.at(-1));
          return run(`shot-${i + 1}-${m}-${length}s-${resolution}`, "shots", m, v.architecture, {
            ...v.params,
            resolution,
            duration: length,
            first_image: frame.url,
            prompt: shotPrompt(script, style, i),
          });
        }),
      ),
    );
  } else if (stage === "multi") {
    // multi <model...>: one multi-shot clip with every keyframe as a reference image.
    const kf = flag("kf", "nano-banana-3");
    const frames = script.panels.map((_, i) => results.find((r) => r.key === `kf-${kf}-${i + 1}`)?.url);
    if (frames.some((f) => !f)) throw new Error("run keyframes first");
    await Promise.all(
      rest.map((m) => {
        const v = VIDEO_MODELS[m];
        const resolution = res === "draft" ? v.draft : (res ?? v.params.resolution);
        const length = String(v.durations.find((d) => d >= Number(seconds)) ?? v.durations.at(-1));
        return run(`multi-${m}-${length}s-${resolution}`, "multi", m, v.architecture, {
          ...v.params,
          resolution,
          duration: length,
          image: frames[0],
          additional_images: frames.slice(1),
          prompt: keyframeFilmPrompt(script, style, Number(length)),
        });
      }),
    );
  } else {
    throw new Error(`unknown stage ${stage}`);
  }
  console.log(`spent ${before - (await balance())} gems`);
  report();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
