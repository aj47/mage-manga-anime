import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fixture from "../bakeoff/script.json";
import { styleOf } from "../lib/client/actions";
import { keyframePrompt, pagePrompt, filmOpening } from "../lib/prompts";
import { STYLES, StyleSchema, getStyle } from "../lib/styles";
import type { Project } from "../lib/types";

const own = {
  page: "black-and-white manga, scratchy dip-pen lines, dense stippling, tall narrow faces",
  anime: "rough pencil-test anime, flat washes of grey-blue, visible paper grain",
};

test("a style of the user's own stands in for a preset everywhere a prompt is written", () => {
  assert.equal(getStyle(own).page, own.page);
  assert.equal(getStyle(own).plain, "Custom style");
  assert.equal(getStyle("shojo").label, "Shojo");
  // A share link names the style without carrying it.
  assert.equal(getStyle("custom").plain, "Custom style");
  assert.equal(getStyle("no-such-style").id, STYLES[0].id);
  assert.ok(StyleSchema.safeParse(own).success);
  assert.ok(StyleSchema.safeParse("seinen").success);
  assert.ok(!StyleSchema.safeParse({ page: "x", anime: own.anime }).success);

  const { script } = fixture;
  const page = pagePrompt(script, own, ["Kaede"], true);
  assert.match(page, /scratchy dip-pen lines/);
  // The sheets are named first and the style picture last, the order they are attached in.
  assert.ok(page.indexOf("1. Kaede") < page.indexOf("The last reference image shows the art style"));
  assert.match(page, /Take nothing else from it/);
  assert.doesNotMatch(pagePrompt(script, own), /last reference image/);
  assert.doesNotMatch(pagePrompt(script, "shonen"), /last reference image/);
  assert.match(keyframePrompt(script, own, 0), /rough pencil-test anime/);
  assert.match(filmOpening(own, 15, 5, "English"), /rough pencil-test anime/);
});

test("a project sends its own directions only when it was started with them", () => {
  const base = { id: "p", idea: "x", versions: [], films: {}, createdAt: 0 } as Omit<Project, "style">;
  assert.equal(styleOf({ ...base, style: "seinen" }), "seinen");
  assert.deepEqual(styleOf({ ...base, style: "custom", customStyle: { ...own, image: "data:image/jpeg;base64,AAAA" } }), own);
  // A picture left over from another choice is not used.
  assert.equal(styleOf({ ...base, style: "shojo", customStyle: { ...own, image: "data:image/jpeg;base64,AAAA" } }), "shojo");
});

test("the style is read from a picture, and the picture goes to the page as the last reference", async (t) => {
  const original = process.cwd();
  const temp = mkdtempSync(join(tmpdir(), "koma-style-"));
  t.after(() => {
    process.chdir(original);
    rmSync(temp, { recursive: true, force: true });
  });
  Object.assign(process.env, {
    MAGE_MOCK: "0",
    MAGE_API_KEY: "dummy",
    ACCESS_CODE: "",
    VERCEL: "",
    DEMO_GEM_LIMIT: "100000",
    UPSTASH_REDIS_REST_URL: "",
    UPSTASH_REDIS_REST_TOKEN: "",
    DIRECTOR_BASE_URL: "https://director.test/v1",
    DIRECTOR_API_KEY: "dummy",
    DIRECTOR_MODEL: "vision",
  });
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  let replies = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init.body)) });
    if (String(url).startsWith("https://director.test")) {
      // The first reply is malformed, which the route retries once.
      const content = replies++ ? "```json\n" + JSON.stringify(own) + "\n```" : "not json";
      return Response.json({ choices: [{ finish_reason: "stop", message: { content } }] });
    }
    return Response.json({ request_id: "test", status: "queued" });
  });
  const { POST: style } = await import("../app/api/style/route");
  const { POST: page } = await import("../app/api/page/route");
  process.chdir(temp);
  const req = (body: unknown) => new Request("https://example.org", { method: "POST", body: JSON.stringify(body) });
  const image = "data:image/jpeg;base64,/9j/AAAA";

  assert.equal((await style(req({ image: "https://example.org/a.jpg" }))).status, 400);
  const read = await style(req({ image }));
  assert.equal(read.status, 200);
  assert.deepEqual(await read.json(), own);
  assert.equal(sent.length, 2);
  assert.match(JSON.stringify(sent[1].body), /data:image\/jpeg;base64,\/9j\/AAAA/);

  const sheet = { name: "Kaede", url: "https://cdn.mage.space/sheet.png" };
  const drawn = await page(req({ operation: crypto.randomUUID(), script: fixture.script, style: own, sheets: [sheet], styleImage: image }));
  assert.equal(drawn.status, 200);
  const submitted = sent.at(-1)!.body;
  assert.equal(submitted.image, sheet.url);
  assert.deepEqual(submitted.additional_images, [image]);
  assert.match(String(submitted.prompt), /scratchy dip-pen lines/);
  assert.match(String(submitted.prompt), /The last reference image shows the art style/);

  // An edit works from the page itself, so the style picture is not attached.
  const edited = await page(
    req({
      operation: crypto.randomUUID(),
      script: fixture.script,
      style: own,
      styleImage: image,
      edit: { imageUrl: "https://cdn.mage.space/page.png", instruction: "make it rain" },
    }),
  );
  assert.equal(edited.status, 200);
  assert.equal(sent.at(-1)!.body.image, "https://cdn.mage.space/page.png");
  assert.equal(sent.at(-1)!.body.additional_images, undefined);
});
