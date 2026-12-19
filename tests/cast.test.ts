import { test } from "node:test";
import assert from "node:assert/strict";
import fixture from "../bakeoff/script.json";
import { appearance, drawn, fill, tidy } from "../lib/cast";
import { animateStory, pagesToAnimate, pagesWaiting, renderWaiting, storyFilmCost, waitingFilmCost } from "../lib/client/actions";
import { DEFAULT_FILM_OPTIONS, draftOptions, estimateFilm } from "../lib/film";
import { planFromScript, renderPlan, voicePrompt } from "../lib/prompts";
import { getVoice } from "../lib/client/store";
import { sampleLine, sampleVoice } from "../lib/client/actions";
import { drawKey, keepsFace, removePage, reviseStoryboard, revisePage, startProject, suggestNext, undoRewrite, wantsSheet } from "../lib/client/actions";
import { addProject, getProject, getProjects, patchProject } from "../lib/client/store";
import { keyframePrompt, pagePrompt, sheetPrompt } from "../lib/prompts";
import { IDEA_MAX, seriesPages, sharedSheets } from "../lib/series";
import type { Project, Script } from "../lib/types";

const script = fixture.script as Script;
const [kaede] = script.characters;
const director = {
  MAGE_MOCK: "0",
  ACCESS_CODE: "",
  VERCEL: "",
  DIRECTOR_BASE_URL: "https://director.test/v1",
  DIRECTOR_API_KEY: "dummy",
  DIRECTOR_MODEL: "writer",
  DIRECTOR_SCRIPT_MODEL: "",
};
const reply = (content: unknown) => Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }] });
const request = (body: unknown) => new Request("https://example.org", { method: "POST", body: JSON.stringify(body) });

test("the outfit and the height are drawn, and nothing else about a character is", () => {
  const dressed = { ...kaede, look: "Sixteen, wiry, choppy black hair", outfit: "red kimono, paper umbrella", height: "short" as const };
  assert.equal(appearance(dressed), "Sixteen, wiry, choppy black hair. Outfit: red kimono, paper umbrella");
  assert.equal(appearance({ look: " as before ", outfit: " " }), "as before");
  assert.match(drawn(dressed), /Outfit: red kimono, paper umbrella\. Short: clearly smaller/);
  const cast: Script = { ...script, characters: [{ ...dressed, role: "the courier", personality: "reckless", voice: "bright" }] };
  for (const prompt of [pagePrompt(cast, "shonen"), keyframePrompt(cast, "shonen", 0)]) {
    assert.match(prompt, /Kaede: Sixteen, wiry, choppy black hair\. Outfit: red kimono, paper umbrella\. Short:/);
    // A role, a personality and a voice are written and heard, never drawn.
    assert.ok(!prompt.includes("reckless") && !prompt.includes("the courier") && !prompt.includes("bright"));
  }
  // A character as older scenes saved it reads exactly as it did.
  assert.ok(pagePrompt(script, "shonen").includes(`- ${kaede.name}: ${kaede.look}\n`));
});

test("only what is drawn makes a page out of date", () => {
  const project = { script, sheets: [] } as unknown as Project;
  const change = (fields: object) => ({ ...project, script: { ...script, characters: script.characters.map((c) => ({ ...c, ...fields })) } });
  assert.equal(drawKey(project), drawKey(change({ role: "a rival", personality: "cocky", voice: "low", height: "average", outfit: " " })));
  assert.notEqual(drawKey(project), drawKey(change({ outfit: "a red kimono" })));
  assert.notEqual(drawKey(project), drawKey(change({ height: "tall" })));
});

test("a sheet is drawn from text, from a picture, or from the earlier sheet with a new outfit", () => {
  assert.ok(!sheetPrompt("Kaede", "wiry").includes("reference image"));
  assert.match(sheetPrompt("Kaede", "wiry", "picture"), /Base the character on the subject of the reference image/);
  assert.ok(!sheetPrompt("Kaede", "wiry", "picture").includes("Dress them"));
  const redressed = sheetPrompt("Kaede", "wiry. Outfit: red kimono", "sheet", true);
  assert.match(redressed, /earlier design sheet\. Keep their face, hair, build/);
  assert.match(redressed, /Dress them in the outfit described above/);

  const sheet = { requestId: "r", status: "ready" as const, url: "https://cdn.mage.space/sheet.png", drawnFrom: { look: kaede.look, outfit: "" } };
  const project = (fields: object, with_ = sheet) =>
    ({ script: { ...script, characters: [{ ...kaede, ...fields }] }, sheets: [with_] }) as unknown as Project;
  // Only the outfit changed: the face is kept.
  assert.equal(keepsFace(project({ outfit: "red kimono" }), 0), sheet.url);
  // Nothing changed, the body changed, or the sheet predates the record: a fresh drawing.
  assert.equal(keepsFace(project({}), 0), undefined);
  assert.equal(keepsFace(project({ look: "someone else", outfit: "red kimono" }), 0), undefined);
  assert.equal(keepsFace(project({ outfit: "red kimono" }, { ...sheet, drawnFrom: undefined } as never), 0), undefined);
});

test("what the user wrote is kept and the director fills only what was left empty", async (t) => {
  Object.assign(process.env, director);
  assert.deepEqual(fill({ name: "A", look: "", role: "mine" }, { name: "A", look: "theirs", role: "theirs", voice: "low" }), {
    name: "A",
    look: "theirs",
    role: "mine",
    voice: "low",
  });
  assert.deepEqual(tidy({ name: " A ", look: " x ", outfit: " ", role: "", voice: " low " }), { name: "A", look: "x", voice: "low" });
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const messages = JSON.parse(String(init.body)).messages;
    asked.push(messages[0].content + "\n" + messages[1].content);
    return reply({
      ...script,
      characters: [
        // The director rewrites the look, returns a null and overruns a limit. None of it may fail the script.
        { name: "Mika", look: "a look the director made up", outfit: "a grey hoodie", role: null, personality: "x".repeat(900), voice: "soft and slow" },
        ...script.characters.slice(0, 1),
      ],
    });
  });
  const { POST } = await import("../app/api/script/route");
  const mika = { name: "Mika", look: "", role: "A rival courier who wants the letter first", height: "tall" };
  const idea = "She runs. ".repeat(500);
  assert.ok(idea.length > 600 && idea.length <= IDEA_MAX);
  const response = await POST(request({ idea, style: "shonen", cast: [mika] }));
  assert.equal(response.status, 200);
  const { script: written } = (await response.json()) as { script: Script };
  assert.match(asked[0], /A detailed idea is followed, not paraphrased/);
  assert.ok(asked[0].includes(idea.trim()));
  assert.match(asked[0], /"role":"A rival courier who wants the letter first"/);
  assert.deepEqual(written.characters[0], {
    name: "Mika",
    look: "a look the director made up",
    role: mika.role,
    height: "tall",
    outfit: "a grey hoodie",
    personality: "x".repeat(200),
    voice: "soft and slow",
  });
  assert.equal(written.characters[1].name, kaede.name);
  // An idea past the limit is refused rather than cut without saying so.
  assert.equal((await POST(request({ idea: "x".repeat(IDEA_MAX + 1), style: "shonen" }))).status, 400);
});

test("a story is planned as pages and each page is written from its own part", async (t) => {
  Object.assign(process.env, director);
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const user = JSON.parse(String(init.body)).messages[1].content as string;
    // The fixture has no voices, so each script is followed by a request that casts them.
    if (user.startsWith("Story: ")) return reply({});
    asked.push(user);
    return reply(user.startsWith("Pages: 3") ? { pages: ["She takes the letter.", "The spirit gives chase.", "She hands it over."] } : script);
  });
  const outline = await import("../app/api/outline/route");
  const planned = await outline.POST(request({ idea: "A courier outruns a storm.", pages: 3, cast: [{ name: "Mika", look: "", role: "the rival" }] }));
  const { beats } = (await planned.json()) as { beats: string[] };
  assert.equal(beats.length, 3);
  assert.match(asked[0], /"role":"the rival"/);
  // One page is not a story to plan.
  assert.equal((await outline.POST(request({ idea: "A courier outruns a storm.", pages: 1 }))).status, 400);

  const { POST } = await import("../app/api/script/route");
  const plan = { idea: "A courier outruns a storm.", beats, page: 2 };
  assert.equal((await POST(request({ idea: beats[1], style: "shonen", plan }))).status, 200);
  const page2 = asked.at(-1)!;
  assert.match(page2, /This is page 2 of a 3-page story/);
  assert.match(page2, /1\. She takes the letter\.\n2\. The spirit gives chase\.\n3\. She hands it over\./);
  assert.match(page2, /do not resolve the story yet/);
  assert.ok(!page2.includes("everyone the whole story needs"));
  await POST(request({ idea: beats[0], style: "shonen", plan: { ...plan, page: 1 } }));
  assert.match(asked.at(-1)!, /everyone the whole story needs/);
  await POST(request({ idea: beats[2], style: "shonen", plan: { ...plan, page: 3 } }));
  assert.match(asked.at(-1)!, /pay the story off/);
  assert.equal((await POST(request({ idea: "x y z", style: "shonen", plan: { ...plan, page: 4 } }))).status, 400);
});

test("a sheet drawn on one page of a story holds the same character on the others", () => {
  const sheet = { requestId: "r", status: "ready" as const, url: "https://cdn.mage.space/kaede.png" };
  const page = (n: number, extra: Partial<Project> = {}): Project => ({
    id: "p" + n,
    idea: "x",
    style: "shonen",
    script,
    series: { id: "s", page: n },
    versions: [],
    films: {},
    createdAt: n,
    ...extra,
  });
  const first = page(1, { sheets: [sheet, null, { requestId: "q", status: "pending" }] });
  const second = page(2);
  assert.deepEqual(sharedSheets(second, [first, second]), [sheet, null, null]);
  // A different outfit is a different drawing, and a page keeps a sheet of its own.
  const changed = page(3, { script: { ...script, characters: script.characters.map((c) => ({ ...c, outfit: "a red kimono" })) } });
  assert.equal(sharedSheets(changed, [first, changed]), changed.sheets);
  const own = page(4, { sheets: [{ ...sheet, url: "https://cdn.mage.space/own.png" }, null, null] });
  assert.equal(sharedSheets(own, [first, own]), own.sheets);
  assert.equal(sharedSheets(page(5, { series: undefined }), [first]), undefined);
});

test("a story of three pages: one plan, a sheet per character, every page written in order and drawn", async (t) => {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => null, setItem: () => {} } });
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
  Object.defineProperty(globalThis, "location", { value: { origin: "http://localhost" }, configurable: true });
  t.mock.method(globalThis, "setTimeout", (fn: () => void) => queueMicrotask(fn));
  const beats = ["She takes the letter.", "The spirit gives chase.", "She hands it over."];
  interface Sent {
    idea: string;
    plan: { page: number };
    previous?: string;
    cast: unknown[];
    name: string;
    image?: string;
    outfit: string;
    sheets: { name: string; url: string }[];
  }
  const calls: { url: string; body: Sent }[] = [];
  let seq = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (url.startsWith("/api/jobs/")) return Response.json({ status: "completed", gems: 76, url: "https://cdn.mage.space/" + url.split("/").at(-1) });
    calls.push({ url, body });
    if (url === "/api/outline") return Response.json({ beats });
    if (url === "/api/script")
      // The director returns the user's character first, as the server guarantees, then its own.
      return Response.json({ script: { ...script, title: "Page " + body.plan.page, characters: [...body.cast, ...script.characters].slice(0, 3) } });
    if (url === "/api/cast") return Response.json({ requestId: "sheet-" + ++seq, look: body.look || "read from the picture", outfit: body.outfit });
    assert.equal(url, "/api/page");
    return Response.json({ requestId: "page-" + ++seq });
  });

  const described = { name: "Mika", look: "", role: "the rival", voice: "dry", sheet: true };
  const pictured = { name: "", look: "", outfit: "a red kimono", image: "data:image/jpeg;base64,AAAA" };
  // A described character with no look has nothing to draw a sheet from yet. A picture always has.
  assert.equal(wantsSheet(described), false);
  assert.equal(wantsSheet(pictured), true);
  await startProject("A courier outruns a storm. ".repeat(40).trim(), "shonen", false, [described, pictured], undefined, 3);
  for (let i = 0; i < 200; i++) await new Promise((resolve) => setImmediate(resolve));

  const pages = seriesPages(getProjects(), getProjects()[0].series?.id);
  assert.deepEqual(pages.map((p) => p.series!.page), [1, 2, 3]);
  assert.equal(calls.filter((c) => c.url === "/api/outline").length, 1);
  const scripts = calls.filter((c) => c.url === "/api/script").map((c) => c.body);
  // Each page is written from its own part of the plan, and the later ones know what came before.
  assert.deepEqual(scripts.map((s) => [s.idea, s.plan.page]), beats.map((beat, i) => [beat, i + 1]));
  assert.deepEqual(scripts.map((s) => !!s.previous), [false, true, true]);
  assert.deepEqual(scripts[0].cast, [
    { name: "Mika", look: "", role: "the rival", voice: "dry" },
    { name: "Character 2", look: "read from the picture", outfit: "a red kimono" },
  ]);
  // The picture's sheet first, with the outfit the user typed; then one for everyone else on page 1.
  const sheets = calls.filter((c) => c.url === "/api/cast").map((c) => c.body);
  assert.deepEqual(sheets.map((s) => [s.name, !!s.image]), [["Character 2", true], ["Mika", false], [kaede.name, false]]);
  assert.equal(sheets[0].outfit, "a red kimono");
  // All three pages are drawn, each from the same three design sheets.
  const drawings = calls.filter((c) => c.url === "/api/page").map((c) => c.body);
  assert.equal(drawings.length, 3);
  for (const drawing of drawings) assert.deepEqual(drawing.sheets.map((s) => s.name), ["Mika", "Character 2", kaede.name]);
  assert.equal(new Set(drawings.flatMap((d) => d.sheets.map((s) => s.url))).size, 3);
  for (const page of pages) assert.equal(page.versions[0]?.status, "ready");
  // Page 1 keeps the user's own telling; the others hold their part of it.
  assert.match(pages[0].idea, /^A courier outruns a storm\./);
  assert.equal(pages[1].idea, beats[1]);
});

test("the director offers three ways on from a finished page, and different ones when asked again", async (t) => {
  Object.assign(process.env, director);
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    asked.push(JSON.parse(String(init.body)).messages[1].content);
    return reply({ next: ["Kaede follows Mr. Oda inside to hear the reply.", "Hakuro returns, and this time he wants the old man.", "Kaede and Mr. Oda share tea as the rain stops.", "A fourth that is dropped."] });
  });
  const { POST } = await import("../app/api/next/route");
  const response = await POST(request({ script, previous: "Page 1: she took the letter.", avoid: ["She goes home."] }));
  const { next } = (await response.json()) as { next: string[] };
  assert.equal(next.length, 3);
  assert.match(asked[0], /The story before this page:\nPage 1: she took the letter\./);
  assert.ok(asked[0].includes(script.panels.at(-1)!.description));
  assert.match(asked[0], /Already offered, so propose different ones: \["She goes home\."\]/);
  // What a character looks like is no help in deciding what happens next.
  assert.ok(!asked[0].includes(kaede.look));
});

test("each version of a page gets its own suggestions, asked for once", async (t) => {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => null, setItem: () => {} } });
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
  const sent: { script: Script; avoid: string[] }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "/api/next");
    sent.push(JSON.parse(String(init.body)));
    return Response.json({ next: ["idea " + sent.length + "a", "idea " + sent.length + "b"] });
  });
  const version = (id: string, snapshot: Script) => ({ id, snapshot, note: id, requestId: id, status: "ready" as const, url: "https://cdn.mage.space/" + id, createdAt: 1 });
  const edited = { ...script, title: "After the edit" };
  addProject({ id: "ideas", idea: "x", style: "shonen", script, versions: [version("v1", script)], currentVersionId: "v1", films: {}, createdAt: 1 });
  await suggestNext("ideas");
  await suggestNext("ideas");
  assert.equal(sent.length, 1);
  assert.deepEqual(getProject("ideas")!.ideas, { v1: ["idea 1a", "idea 1b"] });
  // The page is edited: the new version is asked about on its own storyboard.
  patchProject("ideas", (p) => ({ ...p, versions: [...p.versions, version("v2", edited)], currentVersionId: "v2" }));
  await suggestNext("ideas");
  assert.equal(sent[1].script.title, "After the edit");
  assert.deepEqual(sent[1].avoid, []);
  // "Other ideas" replaces this version's and says what was already offered. Going back to v1 asks nothing.
  await suggestNext("ideas", true);
  assert.deepEqual(sent[2].avoid, ["idea 2a", "idea 2b"]);
  patchProject("ideas", (p) => ({ ...p, currentVersionId: "v1" }));
  await suggestNext("ideas");
  assert.equal(sent.length, 3);
  assert.deepEqual(getProject("ideas")!.ideas, { v1: ["idea 1a", "idea 1b"], v2: ["idea 3a", "idea 3b"] });
});

test("a note about the story rewrites the storyboard and draws a new page; a note about the drawing repaints it", async (t) => {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => null, setItem: () => {} } });
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
  t.mock.method(globalThis, "setTimeout", (fn: () => void) => queueMicrotask(fn));
  const rewritten: Script = { ...script, logline: "No budgies yet.", panels: script.panels.slice(0, 4) };
  const pages: { script: Script; edit?: { imageUrl: string; instruction: string }; sheets: { name: string }[] }[] = [];
  const order: string[] = [];
  let seq = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (url.startsWith("/api/jobs/")) return Response.json({ status: "completed", gems: 180, url: "https://cdn.mage.space/" + url.split("/").at(-1) });
    order.push(url);
    if (url === "/api/revise") {
      return Response.json(/suspense/.test(body.instruction) ? { kind: "story", script: rewritten } : { kind: "drawing" });
    }
    if (url === "/api/reconcile") return Response.json({ script: body.script, changed: [1] });
    assert.equal(url, "/api/page");
    pages.push(body);
    return Response.json({ requestId: "job-" + ++seq });
  });
  const sheet = { requestId: "s", status: "ready" as const, url: "https://cdn.mage.space/sheet.png" };
  addProject({
    id: "notes",
    idea: "x",
    style: "shonen",
    script,
    sheets: [sheet, null, null],
    versions: [{ id: "v1", snapshot: script, note: "First draft", requestId: "old", status: "ready", url: "https://cdn.mage.space/v1.jpg", createdAt: 1, references: [{ name: kaede.name, url: sheet.url }] }],
    currentVersionId: "v1",
    films: {},
    createdAt: 1,
  });

  await revisePage("notes", "build suspense, do not show them yet");
  let project = getProject("notes")!;
  // The director is asked first. The page is then a fresh draw from the new storyboard, with
  // the design sheets, and is not an edit of the old picture.
  assert.deepEqual(order, ["/api/revise", "/api/page"]);
  assert.equal(pages[0].edit, undefined);
  assert.equal(pages[0].script.logline, "No budgies yet.");
  assert.deepEqual(pages[0].sheets.map((s) => s.name), [kaede.name]);
  assert.equal(project.script!.panels.length, 4);
  const story = project.versions.at(-1)!;
  assert.deepEqual([story.routed, story.status, story.snapshot!.logline, story.source], ["story", "ready", "No budgies yet.", "v1"]);
  // The new page is up to date with the storyboard it was drawn from.
  assert.equal(story.drawnFrom, drawKey(project));

  order.length = 0;
  await revisePage("notes", "make her jacket red");
  project = getProject("notes")!;
  assert.deepEqual(order, ["/api/revise", "/api/page", "/api/reconcile"]);
  assert.deepEqual(pages[1].edit, { imageUrl: story.url, instruction: "make her jacket red" });
  assert.equal(project.versions.at(-1)!.routed, "drawing");
  assert.equal(project.versions.length, 3);
});

test("a note on the storyboard rewrites it for free and can be undone; a page can be removed from a story", async (t) => {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => null, setItem: () => {} } });
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
  const sent: { rewrite: boolean; instruction: string; previous?: string }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    // Only the director is called: a storyboard rewrite draws nothing.
    assert.equal(url, "/api/revise");
    sent.push(JSON.parse(String(init.body)));
    return Response.json({ kind: "story", script: { ...script, title: "Rewritten" } });
  });
  const story = { idea: "x", beats: ["one", "two", "three"], draw: false };
  const page = (n: number): Project => ({ id: "s" + n, idea: "x", style: "shonen", script: { ...script, title: "Page " + n }, review: true, series: { id: "st", page: n }, story, recap: n > 1 ? "so far" : undefined, versions: [], films: {}, createdAt: n });
  [1, 2, 3].forEach((n) => addProject(page(n)));

  await reviseStoryboard("s2", "no kangaroo, keep the suspense");
  assert.deepEqual(sent, [{ script: page(2).script, instruction: "no kangaroo, keep the suspense", previous: "so far", rewrite: true }]);
  assert.equal(getProject("s2")!.script!.title, "Rewritten");
  undoRewrite("s2");
  assert.equal(getProject("s2")!.script!.title, "Page 2");
  assert.equal(getProject("s2")!.undo, undefined);

  // Page 2 goes: page 3 becomes page 2, the plan loses that page, and page 1 is opened.
  removePage("s2");
  assert.equal(getProject("s2"), undefined);
  assert.deepEqual(seriesPages(getProjects(), "st").map((p) => [p.id, p.series!.page]), [["s1", 1], ["s3", 2]]);
  assert.deepEqual(getProject("s3")!.story!.beats, ["one", "three"]);
});

test("a whole story is animated in one go: every drawn page without a film, each as its own film", async (t) => {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => null, setItem: () => {} } });
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
  Object.defineProperty(globalThis, "location", { value: { origin: "http://localhost" }, configurable: true });
  t.mock.method(globalThis, "setTimeout", (fn: () => void) => queueMicrotask(fn));
  const plan = { ...planFromScript(script, "English"), concerns: [] };
  const videos: { model: string; resolution: string }[] = [];
  let seq = 0;
  let running = 0;
  let most = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (url.startsWith("/api/jobs/")) {
      if (url.includes("video")) running--;
      return Response.json({ status: "completed", gems: 76, url: "https://cdn.mage.space/" + url.split("/").at(-1) });
    }
    if (url === "/api/plan") return Response.json({ plan });
    if (url === "/api/check") return Response.json({ visual: "unavailable", dialogue: "unavailable", issues: [], missing: [] });
    if (url.startsWith("/api/download")) return new Response(null, { status: 404 });
    if (url === "/api/video") {
      videos.push(body.options);
      most = Math.max(most, ++running);
      return Response.json({ requestId: "video-" + ++seq });
    }
    assert.equal(url, "/api/keyframes");
    return Response.json({ requestId: "frame-" + ++seq });
  });
  const drawn = (n: number, extra: Partial<Project> = {}): Project => ({
    id: "a" + n,
    idea: "x",
    style: "shonen",
    script,
    series: { id: "anim", page: n },
    currentVersionId: "v",
    versions: [{ id: "v", note: "First draft", requestId: "p", status: "ready", url: "https://cdn.mage.space/page" + n + ".jpg", snapshot: script, createdAt: 1 }],
    films: {},
    createdAt: n,
    ...extra,
  });
  const film = (options = DEFAULT_FILM_OPTIONS) => ({
    options,
    review: false,
    keyframes: script.panels.map((_, i) => ({ requestId: "k" + i, url: "https://cdn.mage.space/k" + i })),
    plan,
    seconds: 15,
    takes: [{ requestId: "t", status: "ready" as const, url: "https://cdn.mage.space/film.mp4" }],
    chosen: 0,
    status: "ready" as const,
    createdAt: 1,
  });
  const pages = [
    drawn(1),
    drawn(2),
    drawn(3, { films: { v: film() } }),
    drawn(4, { films: { v: film(draftOptions(DEFAULT_FILM_OPTIONS)) } }),
    drawn(5, { versions: [], currentVersionId: undefined, review: true }),
  ];
  pages.forEach((p) => addProject(p));
  // A final run takes the pages with no film and the one that only has a draft. A draft run
  // leaves the drafted page alone. A finished film and a storyboard are never touched.
  assert.deepEqual(pagesToAnimate(pages).map((p) => p.id), ["a1", "a2", "a4"]);
  assert.deepEqual(pagesToAnimate(pages, true).map((p) => p.id), ["a1", "a2"]);
  const shots = script.panels.length;
  // The drafted page already has its frames, so only its render is paid for.
  assert.equal(storyFilmCost(pages, DEFAULT_FILM_OPTIONS), 2 * estimateFilm(DEFAULT_FILM_OPTIONS, shots, shots) + estimateFilm(DEFAULT_FILM_OPTIONS, shots, 0));
  assert.equal(storyFilmCost(pages, DEFAULT_FILM_OPTIONS, true), 2 * estimateFilm(draftOptions(DEFAULT_FILM_OPTIONS), shots, shots));

  await animateStory(pages, DEFAULT_FILM_OPTIONS, true);
  for (let i = 0; i < 200; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(videos.length, 2);
  assert.ok(videos.every((v) => v.model === draftOptions(DEFAULT_FILM_OPTIONS).model && v.resolution === "480p"));
  assert.ok(most <= 3);
  for (const id of ["a1", "a2"]) assert.equal(getProject(id)!.films.v.takes[0]?.status, "ready");
  assert.equal(getProject("a3")!.films.v.options.resolution, DEFAULT_FILM_OPTIONS.resolution);
  assert.equal(getProject("a5")!.films.v, undefined);

  // Films that stopped on their shot review are sent to render together, at the price of the render alone.
  const held = { ...film(), takes: [], status: "review" as const };
  const waiting = [drawn(6, { films: { v: held } }), drawn(7, { films: { v: held } }), drawn(8)];
  waiting.forEach((p) => addProject(p));
  assert.deepEqual(pagesWaiting(waiting).map((p) => p.id), ["a6", "a7"]);
  assert.equal(waitingFilmCost(waiting), 2 * estimateFilm(DEFAULT_FILM_OPTIONS, shots, 0));
  videos.length = 0;
  await renderWaiting(waiting);
  for (let i = 0; i < 200; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(videos.length, 2);
  for (const id of ["a6", "a7"]) assert.equal(getProject(id)!.films.v.takes[0]?.status, "ready");
  assert.equal(getProject("a8")!.films.v, undefined);
});

test("a voice is sampled from its description, saved for films and mentioned in the film prompt", async (t) => {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => null, setItem: () => {} } });
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
  t.mock.method(globalThis, "setTimeout", (fn: () => void) => queueMicrotask(fn));
  assert.equal(
    voicePrompt("Kaede", "teenage girl, bright and quick.", 'Not "this" letter.', "stubborn"),
    `A quiet room, no music and no background sound. Kaede (teenage girl, bright and quick; stubborn) says: "Not 'this' letter."`,
  );
  // The sample speaks the character's own first line, or a greeting when they have none.
  const spoken = script.panels.flatMap((p) => p.dialogue).find((d) => d.speaker === kaede.name)!;
  assert.equal(sampleLine(script, kaede.name), spoken.line);
  assert.equal(sampleLine(script, "Nobody"), "Hi, I'm Nobody. This is how I sound.");

  const sent: Record<string, string>[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url.startsWith("/api/jobs/")) return Response.json({ status: "completed", gems: 19, url: "https://cdn3.mage.space/audio/" + url.split("/").at(-1) + ".mp3" });
    assert.equal(url, "/api/voice");
    const body = JSON.parse(String(init.body));
    sent.push(body);
    return Response.json(body.keep ? { id: "ref-" + sent.length, handle: "kvabc" + sent.length } : { requestId: "take-" + sent.length });
  });
  const voiced = { ...script, characters: script.characters.map((c, i) => (i ? c : { ...c, voice: "teenage girl, bright and quick", personality: "stubborn" })) };
  addProject({ id: "voiced", idea: "x", style: "shonen", script: voiced, versions: [], films: {}, createdAt: 1 });
  await sampleVoice("voiced", 0);
  assert.deepEqual(sent[0], { operation: sent[0].operation, name: kaede.name, voice: "teenage girl, bright and quick", personality: "stubborn", line: spoken.line });
  assert.deepEqual(sent[1], { name: kaede.name, keep: "https://cdn3.mage.space/audio/take-1.mp3" });
  const first = getVoice(kaede.name, "Teenage girl, bright and quick ")!;
  assert.deepEqual([first.status, first.url, first.handle, first.reference], ["ready", "https://cdn3.mage.space/audio/take-1.mp3", "kvabc2", "ref-2"]);
  // Another take replaces the saved clip. A different description is a different voice, with no sample yet.
  await sampleVoice("voiced", 0);
  assert.equal(sent[3].replace, "ref-2");
  assert.equal(getVoice(kaede.name, "teenage girl, bright and quick")!.handle, "kvabc4");
  assert.equal(getVoice(kaede.name, "old and slow"), undefined);
  // A character with no voice written has nothing to sample.
  await sampleVoice("voiced", 1);
  assert.equal(sent.length, 4);

  // In the film prompt a saved voice is mentioned by its handle; a described one is only described.
  const plan = planFromScript(script, "English");
  const speakers = [...new Set(plan.shots.flatMap((s) => (s.line?.text ? [s.line.speaker] : [])))];
  const prompt = renderPlan(plan, "shonen", 15, "English", speakers.map((name, i) => ({ name, voice: "a voice", handle: i === 0 ? "kvabc4" : undefined })));
  assert.ok(prompt.includes(`${speakers[0]} speaks in the voice of @kvabc4: a voice.`));
  if (speakers[1]) assert.ok(prompt.includes(`${speakers[1]}: a voice.`));
  assert.equal(prompt.match(/@/g)?.length, 1);
});
