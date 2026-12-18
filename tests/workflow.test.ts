import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FILM_OPTIONS as options } from "../lib/film";
import { addProject, getProject, patchProject, currentVersion } from "../lib/client/store";
import {
  animate,
  rateTake,
  recoverRepaint,
  approveShots,
  drawPage,
  editPlan,
  redoKeyframe,
  restoreFilm,
  resume,
  retryFilm,
} from "../lib/client/actions";
import { readShare, shareLink } from "../lib/client/share";
import type { Project, Script } from "../lib/types";
import { planFromScript } from "../lib/prompts";
import { outcomes } from "../lib/outcomes";
import fixture from "../bakeoff/script.json";

const script: Script = fixture.script;
const fallback = planFromScript(script, "English");
test("fallback preserves the double bubble and surfaces its timing change", () => {
  assert.deepEqual(
    fallback.shots.flatMap((s) => (s.line ? [s.line.text] : [])),
    script.panels.flatMap((p) => p.dialogue.map((d) => d.line)),
  );
  assert(fallback.concerns?.length);
});
// Simulate a director that verified these placements against the artwork.
const plan = { ...fallback, concerns: [] };
const pageUrl = "https://cdn.mage.space/page.jpg";
const project = (id: string): Project => ({
  id,
  style: "shonen",
  idea: "demo",
  script,
  createdAt: Date.now(),
  currentVersionId: "a",
  versions: [
    { id: "a", note: "v1", url: pageUrl, status: "ready", createdAt: Date.now(), requestId: "old", snapshot: script },
  ],
  films: {},
});
const wait = () => new Promise((resolve) => setImmediate(resolve));
const ok = (value: unknown) => Response.json(value);

test("local pipeline with fake network and no generation credentials", async (t) => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => null, setItem: () => {} },
  });
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
  Object.defineProperty(globalThis, "location", { value: { origin: "http://localhost" }, configurable: true });
  t.mock.method(globalThis, "setTimeout", (fn: () => void) => queueMicrotask(fn));
  let failFrame = -1,
    failVideo = false,
    interruptPaint = false,
    failNextTake = false,
    interrupt = false,
    issues = false,
    seq = 0;
  const frames: number[] = [],
    videoOps: string[] = [],
    drawings: Script[] = [];
  const failures = new Set<string>();
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (url.startsWith("/api/jobs/")) {
      const id = url.split("/").at(-1)!;
      return failures.has(id)
        ? ok({ status: "failed", error: { message: "failed" } })
        : ok({ status: "completed", gems: 76, url: "https://cdn.mage.space/" + id });
    }
    if (url === "/api/plan")
      return ok({ plan: issues ? { ...plan, concerns: [{ shot: 1, problem: "position", fix: "direction" }] } : plan });
    if (url === "/api/reconcile") return ok({ script: { ...script, setting: "updated" }, changed: [2] });
    if (url === "/api/check") return ok({ visual: "unavailable", dialogue: "unavailable", issues: [], missing: [] });
    if (url.startsWith("/api/download")) return new Response(null, { status: 404 });
    const id = String(++seq);
    assert.match(body.operation, /^[a-f0-9-]{36}$/);
    if (url === "/api/keyframes") {
      if (interruptPaint) throw new Error("offline");
      frames.push(body.index);
      drawings.push(body.script);
      if (body.index === failFrame) failures.add(id);
    } else if (url === "/api/video") {
      videoOps.push(body.operation);
      if (interrupt) throw Error("lost response");
      if (failVideo || failNextTake) failures.add(id);
      failNextTake = false;
    } else assert.equal(url, "/api/page");
    return ok({ requestId: id });
  });
  const id = "preserve";
  addProject(project(id));
  const film = () => getProject(id)!.films.a;
  patchProject(id, (p) => ({ ...p, script: { ...script, setting: "draft" } }));
  await animate(id, options);
  assert.equal(drawings[0].setting, script.setting);
  assert.equal(film().status, "ready");
  const original = film().takes[0].url;
  assert(original);
  const n = frames.length;
  await animate(id, options, true);
  assert.equal(film().status, "review");
  assert.equal(film().history![0].takes[0].url, original);
  const link = await shareLink(getProject(id)!);
  assert.equal((await readShare(new URL(link!).hash))?.filmUrl, original);
  assert.equal(frames.length, n);
  editPlan(id, "a", (plan) => ({ ...plan, shots: plan.shots.map((s, i) => (i ? s : { ...s, camera: "manual" })) }));
  await redoKeyframe(id, "a", 1, "correction");
  assert.equal(film().plan!.shots[0].camera, "manual");
  const previous = film().keyframes[1].url;
  interruptPaint = true;
  await redoKeyframe(id, "a", 1, "correction");
  assert(film().repaint);
  recoverRepaint(id, "a", true);
  assert.equal(film().keyframes[1].url, previous);
  interruptPaint = false;
  restoreFilm(id, "a");
  assert.equal(film().takes[0].url, original);
  failVideo = true;
  await animate(id, { ...options, format: "9:16" });
  assert.equal(film().status, "failed");
  restoreFilm(id, "a");
  assert.equal(film().takes[0].url, original);
  failVideo = false;
  await drawPage(id, "edit", "change panel");
  const edited = currentVersion(getProject(id)!)!;
  assert.equal(edited.snapshot!.setting, "updated");
  frames.length = 0;
  await animate(id, options, true);
  assert.deepEqual(frames, [2]);
  assert.equal(drawings.at(-1)!.setting, "updated");

  addProject(project("partial"));
  failFrame = 2;
  await animate("partial", options);
  const partial = () => getProject("partial")!.films.a;
  assert.equal(partial().keyframes.filter((k) => k.url).length, n - 1);
  failFrame = -1;
  frames.length = 0;
  retryFilm("partial", "a");
  await wait();
  assert.deepEqual(frames, [2]);
  assert.equal(partial().status, "review");
  interrupt = true;
  await approveShots("partial");
  assert.equal(partial().status, "paused");
  const interrupted = videoOps.at(-1);
  interrupt = false;
  retryFilm("partial", "a");
  await wait();
  assert.equal(videoOps.at(-1), interrupted);
  assert.equal(partial().status, "ready");
  assert.equal(partial().takes[0].check?.visual, "failed");
  const count = videoOps.length;
  resume("partial");
  assert.equal(videoOps.length, count);

  // Asking for a film makes a film: what the director flags is kept with the plan, and
  // the render goes ahead unless the user asked to be stopped.
  addProject(project("flagged"));
  issues = true;
  await animate("flagged", options);
  assert.equal(getProject("flagged")!.films.a.status, "ready");
  assert.equal(getProject("flagged")!.films.a.plan!.concerns!.length, 1);
  const rendered = videoOps.length;
  assert.equal(rendered, count + 1);

  addProject(project("warning"));
  await animate("warning", { ...options, takes: 2, pause: true });
  assert.equal(getProject("warning")!.films.a.status, "review");
  assert.equal(videoOps.length, rendered);
  await approveShots("warning");
  assert.equal(videoOps.length, rendered + 2);
  assert.notEqual(videoOps.at(-1), videoOps.at(-2));
  assert(getProject("warning")!.films.a.takes.every((t) => t.status === "ready"));

  issues = false;
  failNextTake = true;
  addProject(project("two"));
  await animate("two", { ...options, takes: 2 });
  const pair = () => getProject("two")!.films.a;
  assert.equal(pair().status, "ready");
  assert.equal(pair().chosen, 1);
  const keeper = pair().takes[1].requestId;
  const rejected = pair().takes[0].operation;
  retryFilm("two", "a", 0);
  await wait();
  assert.notEqual(pair().takes[0].operation, rejected);
  assert.equal(pair().takes[1].requestId, keeper);
  rateTake("two", "a", 1, { kept: true });
  const stats = outcomes([getProject("two")!]);
  assert.equal(stats.firstKept, 1);
  assert.equal(stats.perFilm, (n + 2) * 76);
});
