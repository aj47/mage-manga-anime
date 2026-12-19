import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Workspace } from "../components/Workspace";
import {
  DEFAULT_FILM_OPTIONS,
  draftSaves,
  renderWait,
  FilmOptionsSchema,
  draftOptions,
  estimateFilm,
  fitLines,
  isDraft,
  lineSeconds,
  shotTimes,
  tightLines,
  type Plan,
} from "../lib/film";
import { animate, approveShots, drawKey, drawPage, openExample, remixExample } from "../lib/client/actions";
import { addProject, getProject } from "../lib/client/store";

// Drafts are tested against a Cherry 2 Pro final, the setting where a draft saves money.
const options = { ...DEFAULT_FILM_OPTIONS, model: "cherry-2-pro" as const, resolution: "1080p" };

test("films default to Muse Video 2 at 720p, and a draft is only offered where it saves money", () => {
  assert.deepEqual([DEFAULT_FILM_OPTIONS.model, DEFAULT_FILM_OPTIONS.resolution], ["muse-video-2", "720p"]);
  assert(FilmOptionsSchema.safeParse(DEFAULT_FILM_OPTIONS).success);
  // A 15-second Muse final is about 1,800 gems, a Cherry 2 480p draft about 1,600: no draft.
  assert.equal(draftSaves(DEFAULT_FILM_OPTIONS, 5), false);
  assert.equal(draftSaves(options, 5), true);
  assert.equal(draftSaves(draftOptions(options), 5), false);
  assert.equal(renderWait(DEFAULT_FILM_OPTIONS), "about 2 minutes");
  assert.equal(renderWait(options), "about 5 minutes");
});
import { exampleProject, exampleRebuilt, hasExample } from "../lib/examples";
import { GALLERY } from "../lib/gallery";
import { planFromScript, renderPlan } from "../lib/prompts";
import type { Project, Script } from "../lib/types";
import fixture from "../bakeoff/script.json";

const script: Script = fixture.script;
const shot = (seconds: number, text = "") => ({
  seconds,
  camera: "hold",
  action: "stands",
  moving: "",
  line: text ? { speaker: "Kaede", tone: "flat", text } : null,
});

test("a line that cannot be said in its shot is flagged, then given time from the shots with most to spare", () => {
  assert.equal(lineSeconds(""), 0);
  assert.equal(lineSeconds("Not this letter."), 2);
  assert.equal(lineSeconds("Little runner... the storm takes everything tonight."), 3.5);
  const plan: Plan = {
    sound: "rain",
    shots: [shot(2, "Little runner, the storm takes everything tonight."), shot(5), shot(4, "Not this letter."), shot(4)],
  };
  assert.deepEqual(tightLines(plan, 15), [{ shot: 1, need: 3.5, has: 2 }]);
  const fitted = fitLines(plan, 15);
  assert.deepEqual(tightLines(fitted, 15), []);
  const times = shotTimes(fitted, 15);
  assert.equal(times.at(-1)!.to, 15);
  assert(times.every((t, i) => t.to - t.from >= Math.max(1.5, lineSeconds(fitted.shots[i].line?.text ?? ""))));
  // Only timing moves, and a plan that already fits is returned untouched.
  assert.deepEqual(
    fitted.shots.map((s) => s.line),
    plan.shots.map((s) => s.line),
  );
  assert.equal(fitLines(fitted, 15), fitted);
  // Too much dialogue for the clip: it gets as close as it can and still reports what is left.
  const crowded: Plan = { sound: "", shots: [0, 1, 2].map(() => shot(1, "One two three four five six seven eight nine ten.")) };
  assert(tightLines(fitLines(crowded, 10), 10).length > 0);
});

test("the film prompt carries a voice for each character who speaks, and no one else", () => {
  const plan = planFromScript(script, "English");
  const cast = [
    { name: "Kaede", voice: "teenage girl, bright and quick" },
    { name: "Hakuro", voice: "ancient, deep and slow" },
    { name: "Nobody", voice: "never heard" },
    { name: "Mr. Oda" },
  ];
  const prompt = renderPlan(plan, "shonen", 15, "English", cast);
  assert.match(prompt, /Voices, the same in every shot: Kaede: teenage girl, bright and quick\. Hakuro: ancient, deep and slow\./);
  assert.doesNotMatch(prompt, /never heard/);
  assert.doesNotMatch(renderPlan(plan, "shonen", 15, "English"), /Voices,/);
});

test("a draft is a valid, cheaper setting that keeps the format and language", () => {
  const vertical = { ...options, format: "9:16" as const, language: "ja" as const, takes: 2 as const };
  const draft = draftOptions(vertical);
  assert(FilmOptionsSchema.safeParse(draft).success);
  assert(isDraft(draft) && !isDraft(options));
  assert.deepEqual([draft.format, draft.language, draft.takes], ["9:16", "ja", 1]);
  assert(estimateFilm(draft, 5, 0) * 5 < estimateFilm(options, 5, 0));
});

test("every gallery example opens as a complete project from bundled files", () => {
  for (const item of GALLERY) {
    assert(hasExample(item.slug));
    const project = exampleProject(item.slug)!;
    const film = project.films.example;
    const panels = project.script!.panels.length;
    assert.equal(film.keyframes.length, panels);
    assert.equal(film.plan!.shots.length, panels);
    assert.equal(film.takes[0].starts!.length, panels);
    assert(FilmOptionsSchema.safeParse(film.options).success);
    assert.equal(film.takes[0].check!.status, "done");
    for (const url of [project.versions[0].url!, film.takes[0].url!, ...film.keyframes.map((k) => k.url!)])
      assert(existsSync("public" + url), url);
    for (const flag of [...film.takes[0].check!.issues, ...(film.takes[0].check!.suspectLines ?? [])])
      assert(flag.shot >= 1 && flag.shot <= panels);
  }
  assert(exampleRebuilt("storm") && !exampleRebuilt("market"));
  assert.equal(exampleProject("missing"), null);
});

test("changing a voice does not make the page out of date", () => {
  const project = { script, sheets: [] } as unknown as Project;
  const voiced = { ...project, script: { ...script, characters: script.characters.map((c) => ({ ...c, voice: "low" })) } };
  assert.equal(drawKey(project), drawKey(voiced));
  const redrawn = { ...project, script: { ...script, characters: script.characters.map((c) => ({ ...c, look: "new" })) } };
  assert.notEqual(drawKey(project), drawKey(redrawn));
});

test("drafts, fixes and examples: what is sent, what is kept and what never spends", async (t) => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => null, setItem: () => {} },
  });
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
  Object.defineProperty(globalThis, "location", { value: { origin: "http://localhost" }, configurable: true });
  t.mock.method(globalThis, "setTimeout", (fn: () => void) => queueMicrotask(fn));
  const plan = { ...planFromScript(script, "English"), concerns: [] };
  const videos: { options: typeof options; voices: unknown[] }[] = [];
  const paid: string[] = [];
  let seq = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (url.startsWith("/api/jobs/"))
      return Response.json({ status: "completed", gems: 1, url: "https://cdn.mage.space/" + url.split("/").at(-1) });
    if (url === "/api/plan") return Response.json({ plan });
    if (url === "/api/check")
      return Response.json({ visual: "unavailable", dialogue: "unavailable", issues: [], missing: [] });
    if (url.startsWith("/api/download")) return new Response(null, { status: 404 });
    paid.push(url);
    if (url === "/api/video") videos.push(body);
    return Response.json({ requestId: String(++seq) });
  });

  const id = "drafting";
  const voiced: Script = {
    ...script,
    characters: script.characters.map((c, i) => (i ? c : { ...c, voice: "teenage girl, bright and quick" })),
  };
  addProject({
    id,
    style: "shonen",
    idea: "demo",
    script: voiced,
    createdAt: Date.now(),
    currentVersionId: "a",
    versions: [
      { id: "a", note: "v1", url: "https://cdn.mage.space/page.jpg", status: "ready", createdAt: 1, requestId: "old", snapshot: script },
    ],
    filmOptions: options,
    films: {},
  });
  const film = () => getProject(id)!.films.a;

  // A draft renders on the cheap tier and leaves the chosen settings for the final.
  await animate(id, options, false, { draft: true });
  assert.equal(film().status, "ready");
  assert(isDraft(film().options));
  assert.deepEqual([videos[0].options.model, videos[0].options.resolution], ["cherry-2", "480p"]);
  assert.deepEqual(getProject(id)!.filmOptions, options);
  // The page was drawn before the voice was written; the film still gets it, with no redraw.
  assert.deepEqual(videos[0].voices, [{ name: voiced.characters[0].name, voice: "teenage girl, bright and quick" }]);
  const draftUrl = film().takes[0].url;
  const painted = paid.filter((url) => url === "/api/keyframes").length;

  // Fixing a flagged shot opens the review on that shot, with the flag, and paints nothing new.
  const flags = [{ shot: 3, problem: "The runner leaves the ledge." }];
  await animate(id, options, true, { flags, focus: 2 });
  assert.equal(film().status, "review");
  assert.deepEqual([film().flags, film().focus], [flags, 2]);
  assert.match(renderToStaticMarkup(createElement(Workspace, { project: getProject(id)! })), /Last take · The runner leaves the ledge\./);
  assert.equal(paid.filter((url) => url === "/api/keyframes").length, painted);

  // The final reuses the frames and the plan, and the draft stays in the saved renders.
  await approveShots(id);
  assert.equal(film().status, "ready");
  assert.deepEqual([videos[1].options.model, videos[1].options.resolution], ["cherry-2-pro", "1080p"]);
  assert.equal(film().history!.find((old) => old.takes[0]?.url === draftUrl)?.takes[0].url, draftUrl);
  assert.equal(paid.filter((url) => url === "/api/keyframes").length, painted);

  // A draft can also be chosen from the review.
  await animate(id, options, true);
  await approveShots(id, true);
  assert(isDraft(film().options));
  assert.deepEqual(getProject(id)!.filmOptions, options);

  // A saved example opens complete, lets the shots be reviewed, and never sends a paid job.
  const before = paid.length;
  assert(openExample("market"));
  const example = "example-market";
  const shown = renderToStaticMarkup(createElement(Workspace, { project: getProject(example)! }));
  assert.match(shown, /Saved example/);
  assert.match(shown, /Fix shot 3/);
  assert.match(shown, /Heard · /);
  assert.doesNotMatch(shown, /Retake ·|Render the final|Redraw<\/button>|Apply change/);
  await animate(example, options, true, { flags: [{ shot: 3, problem: "line dropped" }], focus: 2 });
  assert.equal(getProject(example)!.films.example.status, "review");
  const review = renderToStaticMarkup(createElement(Workspace, { project: getProject(example)! }));
  assert.match(review, /Remix it to render your own/);
  assert.doesNotMatch(review, /Render the film|Render the draft/);
  await approveShots(example);
  await approveShots(example, true);
  await drawPage(example, "Redraw");
  await animate(example, { ...options, format: "9:16" });
  assert.equal(getProject(example)!.films.example.status, "review");
  assert.equal(paid.length, before);

  // Remixing starts the user's own scene at the storyboard, with nothing drawn.
  const mine = getProject(remixExample(example)!)!;
  assert.deepEqual([mine.review, mine.versions.length, mine.example], [true, 0, undefined]);
  assert.deepEqual(mine.script, getProject(example)!.script);
  assert.equal(paid.length, before);
});
