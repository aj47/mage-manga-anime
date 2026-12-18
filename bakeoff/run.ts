/**
 * Model bake-off. Runs the same script through the candidate models and writes a
 * side-by-side review page, so model choices are made from results rather than docs.
 *
 *   pnpm bakeoff balance
 *   pnpm bakeoff script "<idea>" [style]     write bakeoff/script.json with the director
 *   pnpm bakeoff pages [model...]            whole page in one image, per page model
 *   pnpm bakeoff panels                      character sheet, then one image per panel
 *   pnpm bakeoff edit <key> "<instruction>" [model]  edit an earlier page
 *   pnpm bakeoff keyframes <key> [model]      each panel redrawn as a 16:9 anime frame
 *   pnpm bakeoff shots <panel|all> <model...>  keyframes animated as first frames, one clip per shot
 *   pnpm bakeoff multi <model...>            one multi-shot clip with all keyframes as references
 *   pnpm bakeoff story "<idea>" [style] --tag n  the whole pipeline on a new idea, as the app runs it
 *   pnpm bakeoff style <picture.jpg> --tag n  a page in a style read off a picture, as the app draws it
 *   pnpm bakeoff report                      rebuild bakeoff/out/index.html
 *
 * Options: --seconds 10  --res draft|<token>  --lang Japanese  --format 9:16  --tag name  --max-gems 3000 (stop before a stage if the balance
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
const maxGems = Number(flag("max-gems", "50000"));
const kfFlag = flag("kf", "nano-banana-3")!;
const pageFlag = flag("page", "page-gpt-image-2.6")!;
const langFlag = flag("lang", "English")!;
const formatFlag = flag("format", "16:9")!;
const tagFlag = flag("tag", "")!;
const [stage, ...rest] = args;

fs.mkdirSync(OUT, { recursive: true });
const results: Result[] = fs.existsSync(RESULTS) ? JSON.parse(fs.readFileSync(RESULTS, "utf8")) : [];
const save = () => fs.writeFileSync(RESULTS, JSON.stringify(results, null, 2));

async function mage(pathname: string, init?: RequestInit) {
  // Status reads are retried on network errors, so a blip does not abandon a paid generation.
  // Submits are not, since a retry could start (and charge for) a second one.
  let r: Response | undefined;
  for (let attempt = 0; !r; attempt++) {
    try {
      r = await fetch(BASE + pathname, {
        ...init,
        headers: { Authorization: `Bearer ${process.env.MAGE_API_KEY}`, "Content-Type": "application/json" },
      });
    } catch (error) {
      if (init?.method === "POST" || attempt >= 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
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
  const { pagePrompt, editPrompt, keyframePrompt } = await import("../lib/prompts");
  const { writePlan } = await import("../lib/director");
  const { renderPlan } = await import("../lib/prompts");
  const { fitLines } = await import("../lib/film");
  // As the app does it: the director's plan, every line given time to be said, voices from the cast.
  const writeFilmPrompt = async (sc: import("../lib/types").Script, st: string, pageUrl: string, kf: string[], secs: number, lang: string) =>
    renderPlan(fitLines(await writePlan(sc, st, pageUrl, kf, lang), secs), st, secs, lang, sc.characters);
  const { getStyle, LAYOUTS } = await import("../lib/styles");
  const loadScript = () => JSON.parse(fs.readFileSync(SCRIPT, "utf8")) as { style: string; script: import("../lib/types").Script };

  if (stage === "report") return report();
  if (stage === "script") {
    const { writeScript } = await import("../lib/director");
    const style = rest[1] ?? "shonen";
    fs.writeFileSync(SCRIPT, JSON.stringify({ idea: rest[0], style, script: await writeScript(rest[0], style) }, null, 2));
    return console.log(`wrote ${SCRIPT}`);
  }

  if (stage === "story") {
    // story "<idea>" [style] --tag <name>: the whole pipeline on a new idea, as the app runs it.
    // Used to check that a prompt change holds up on scenes other than the one it was tuned on.
    const { writeScript } = await import("../lib/director");
    const storyStyle = rest[1] ?? "shonen";
    const tag = tagFlag || "story";
    const story = await writeScript(rest[0], storyStyle);
    fs.writeFileSync(path.join(OUT, `${tag}-script.json`), JSON.stringify({ idea: rest[0], style: storyStyle, script: story }, null, 2));
    const pageM = PAGE_MODELS["gpt-image-2.6"];
    const page = await run(`${tag}-page`, "story", "gpt-image-2.6", pageM.architecture, { ...pageM.params, prompt: pagePrompt(story, storyStyle) });
    if (!page?.url) return;
    const kfM = PAGE_MODELS["nano-banana-3"];
    const frames = await Promise.all(
      story.panels.map((_, i) =>
        run(`${tag}-kf-${i + 1}`, "story", "nano-banana-3", kfM.architecture, {
          ...kfM.params,
          aspect_ratio: "16:9",
          prompt: keyframePrompt(story, storyStyle, i),
          image: page.url,
        }),
      ),
    );
    const urls = frames.map((f) => f?.url);
    if (urls.some((u) => !u)) return;
    const v = VIDEO_MODELS[flag("model", "cherry-2-pro")!];
    const length = String(v.durations.reduce((best, d) => (Math.abs(d - story.panels.length * 3) < Math.abs(best - story.panels.length * 3) ? d : best)));
    const resolution = res ?? v.params.resolution;
    await run(`${tag}-film`, "story", String(v.params.model_id), v.architecture, {
      ...v.params,
      resolution,
      duration: length,
      image: urls[0],
      additional_images: urls.slice(1),
      prompt: await writeFilmPrompt(story, storyStyle, page.url, urls as string[], Number(length), langFlag),
    });
    return report();
  }

  if (stage === "style") {
    // style <picture.jpg> --tag <name>: the user's own style, on the fixed script. The picture
    // should already be a small JPEG, as the browser makes it (768px on the long side).
    const { describeStyle } = await import("../lib/director");
    const image = "data:image/jpeg;base64," + fs.readFileSync(rest[0]).toString("base64");
    const own = await describeStyle(image);
    console.log(JSON.stringify(own, null, 2));
    const tag = tagFlag || "style";
    const pageM = PAGE_MODELS["gpt-image-2.6"];
    await run(`${tag}-page`, "style", "gpt-image-2.6", pageM.architecture, {
      ...pageM.params,
      prompt: pagePrompt(loadScript().script, own, [], true),
      image,
      additional_images: [],
    });
    return report();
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
  } else if (stage === "keyframes") {
    // keyframes <pageKey> [model]: each panel of a page redrawn as a 16:9 anime frame.
    const source = results.find((r) => r.key === rest[0]);
    if (!source?.url) throw new Error(`no result named ${rest[0]}`);
    const m = rest[1] ?? "nano-banana-3";
    await Promise.all(
      script.panels.map((_, i) =>
        run(`kf-${m}${tagFlag ? `-${tagFlag}` : ""}-${i + 1}`, "keyframes", m, PAGE_MODELS[m].architecture, {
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
  } else if (stage === "shots") {
    // shots <panel|all> <model...>: animate keyframes as first frames, one clip per shot.
    const frames = rest[0] === "all" ? script.panels.map((_, i) => i) : [Number(rest[0]) - 1];
    const kf = kfFlag;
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
            prompt: `${script.panels[i].motion}${script.panels[i].dialogue.map((d) => ` ${d.speaker} says: "${d.line}"`).join("")}\n${getStyle(style).anime}. Hand-drawn 2D anime with real character animation: bodies change pose, faces act, hair and clothes follow through, effects are animated, the camera moves. Never a still drawing with sliding layers.`,
          });
        }),
      ),
    );
  } else if (stage === "multi") {
    // multi <model...>: one multi-shot clip with every keyframe as a reference image.
    const kf = kfFlag;
    const frames = script.panels.map((_, i) => results.find((r) => r.key === `kf-${kf}-${i + 1}`)?.url);
    if (frames.some((f) => !f)) throw new Error("run keyframes first");
    // --page <key> gives the director the lettered page, as the app does; --lang sets the voices.
    const page = results.find((r) => r.key === pageFlag);
    const language = langFlag;
    const format = formatFlag;
    const tag = tagFlag;
    await Promise.all(
      rest.map(async (m) => {
        const v = VIDEO_MODELS[m];
        const resolution = res === "draft" ? v.draft : (res ?? v.params.resolution);
        const length = String(v.durations.find((d) => d >= Number(seconds)) ?? v.durations.at(-1));
        return run(`multi-${m}-${length}s-${resolution}${tag ? `-${tag}` : ""}`, "multi", m, v.architecture, {
          ...v.params,
          aspect_ratio: format,
          resolution,
          duration: length,
          image: frames[0],
          additional_images: frames.slice(1),
          prompt: await writeFilmPrompt(script, style, page?.url ?? "", frames as string[], Number(length), language),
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
