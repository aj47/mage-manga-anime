import { test } from "node:test";
import assert from "node:assert/strict";
import fixture from "../bakeoff/script.json";
import { characterKey, recap, savedCharacters, seriesPages } from "../lib/series";
import type { Project, Script } from "../lib/types";

const script = fixture.script as Script;
const page = (n: number, extra: Partial<Project> = {}): Project => ({
  id: "p" + n,
  idea: "x",
  style: "shonen",
  script: { ...script, title: "Title " + n, logline: "Logline " + n + "." },
  versions: [],
  films: {},
  createdAt: n,
  ...extra,
});

test("the story so far tells the last page in full and earlier pages in a line", () => {
  const pages = [1, 2, 3].map((n) => page(n).script!);
  const told = recap(pages);
  assert.match(told, /^Page 1, "Title 1": Logline 1\.\nPage 2, "Title 2": Logline 2\.\nPage 3, "Title 3": Logline 3\.\nSetting: /);
  // Only the page being continued from is told panel by panel, with what was said.
  assert.equal(told.match(/Panel 1: /g)?.length, 1);
  assert.ok(told.includes(script.panels.at(-1)!.description));
  assert.ok(told.includes(`"${script.panels.find((p) => p.dialogue.length)!.dialogue[0].line}"`));
  // A long story drops its oldest pages first and never the last one.
  const long = recap(pages, recap([pages[2]]).length + 40).replace(/Page 3, [^]*/, "");
  assert.equal(long, 'Page 2, "Title 2": Logline 2.\n');
  assert.equal(recap([]), "");
});

test("a story's pages are listed in order whatever order they were made in", () => {
  const projects = [page(3, { series: { id: "s", page: 3 } }), page(9), page(1, { series: { id: "s", page: 1 } }), page(2, { series: { id: "t", page: 2 } })];
  assert.deepEqual(
    seriesPages(projects, "s").map((p) => p.id),
    ["p1", "p3"],
  );
  assert.deepEqual(seriesPages(projects, undefined), []);
});

test("only characters with a finished design sheet are offered again, once each, newest first", () => {
  const sheet = (url: string) => ({ requestId: "r-" + url, status: "ready" as const, url });
  const cast = script.characters;
  const projects = [
    page(1, { sheets: [sheet("old"), null] }),
    page(2, { sheets: [sheet("new"), { requestId: "x", status: "pending" }] }),
    page(3, { example: "storm", sheets: [sheet("example")] }),
    page(4, { script: { ...script, characters: [{ ...cast[0], look: "a different look" }] }, sheets: [sheet("other")] }),
  ];
  const saved = savedCharacters(projects);
  assert.deepEqual(
    saved.map((c) => c.url),
    ["other", "new"],
  );
  assert.equal(saved[1].name, cast[0].name);
  assert.equal(saved[1].look, cast[0].look);
  assert.equal(saved[1].requestId, "r-new");
  // A character deleted from the first screen is no longer offered, from any scene it is in.
  assert.deepEqual(
    savedCharacters(projects, 8, [characterKey(cast[0])]).map((c) => c.url),
    ["other"],
  );
});

test("a continued page tells the director the story so far and keeps a carried voice", async (t) => {
  Object.assign(process.env, {
    MAGE_MOCK: "0",
    ACCESS_CODE: "",
    VERCEL: "",
    DIRECTOR_BASE_URL: "https://director.test/v1",
    DIRECTOR_API_KEY: "dummy",
    DIRECTOR_MODEL: "writer",
    DIRECTOR_SCRIPT_MODEL: "",
  });
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    asked.push(JSON.parse(String(init.body)).messages[1].content);
    // The director writes its own voice for everyone, including the carried character.
    const reply = { ...script, characters: script.characters.map((c) => ({ ...c, voice: "a voice the director made up" })) };
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(reply) } }] });
  });
  const { POST } = await import("../app/api/script/route");
  const lead = { name: script.characters[0].name, look: "the look on her design sheet", voice: "bright, quick, slightly hoarse" };
  const response = await POST(
    new Request("https://example.org", {
      method: "POST",
      body: JSON.stringify({ idea: "She reaches the lighthouse.", style: "shonen", cast: [lead], previous: recap([script]) }),
    }),
  );
  assert.equal(response.status, 200);
  const { script: written } = (await response.json()) as { script: Script };
  assert.match(asked[0], /next page of an ongoing story/);
  assert.ok(asked[0].includes(script.panels[0].description));
  assert.match(asked[0], /the look on her design sheet/);
  assert.equal(written.characters[0].look, lead.look);
  assert.equal(written.characters[0].voice, lead.voice);
  // A character who came with no voice gets the director's.
  assert.equal(written.characters[1]?.voice ?? "a voice the director made up", "a voice the director made up");
  assert.equal(asked.length, 1);
});

test("a script that comes back without voices gets them in a second, small request", async (t) => {
  Object.assign(process.env, {
    MAGE_MOCK: "0",
    ACCESS_CODE: "",
    VERCEL: "",
    DIRECTOR_BASE_URL: "https://director.test/v1",
    DIRECTOR_API_KEY: "dummy",
    DIRECTOR_MODEL: "writer",
    DIRECTOR_SCRIPT_MODEL: "",
  });
  const [first, second] = script.characters;
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const user = JSON.parse(String(init.body)).messages[1].content as string;
    const content = calls++
      ? // Asked only about the character with no voice.
        (assert.ok(user.includes(second.name) && !user.includes(`"name":"${first.name}"`)), JSON.stringify({ [second.name]: "old man, gravelly and slow" }))
      : JSON.stringify({ ...script, characters: [{ ...first, voice: "teenage girl, bright and quick" }, { name: second.name, look: second.look }] });
    return Response.json({ choices: [{ finish_reason: "stop", message: { content } }] });
  });
  const { writeScript } = await import("../lib/director");
  const written = await writeScript("x y z", "shonen");
  assert.equal(calls, 2);
  assert.equal(written.characters[0].voice, "teenage girl, bright and quick");
  assert.equal(written.characters[1].voice, "old man, gravelly and slow");
});
