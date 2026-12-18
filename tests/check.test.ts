import { test } from "node:test";
import assert from "node:assert/strict";
import { POST } from "../app/api/check/route";
import { planFromScript } from "../lib/prompts";
import fixture from "../bakeoff/script.json";

test("disabled, malformed and interrupted checks never report a pass", async (t) => {
  Object.assign(process.env, {
    VERCEL: "",
    MAGE_MOCK: "0",
    ACCESS_CODE: "",
    DIRECTOR_BASE_URL: "https://director.invalid",
    DIRECTOR_API_KEY: "fake",
    DIRECTOR_MODEL: "test",
    DIRECTOR_TRANSCRIBE_MODEL: "",
  });
  const plan = planFromScript(fixture.script, "English");
  const body = {
    plan,
    filmUrl: "https://cdn.mage.space/demo.mp4",
    starts: plan.shots.map((_, i) => i * 3),
    listen: true,
    approximate: false,
    strips: plan.shots.map(() => "data:image/jpeg;base64,AA=="),
  };
  const check = async (changes: Partial<typeof body> = {}) =>
    (await POST(new Request("http://localhost", { method: "POST", body: JSON.stringify({ ...body, ...changes }) }))).json();
  let malformed = false;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (!url.endsWith("completions")) throw new Error("timeout");
    return Response.json({ choices: [{ message: { content: malformed ? "{}" : '{"issues":[]}' } }] });
  });
  assert.equal((await check()).dialogue, "unavailable");
  process.env.DIRECTOR_TRANSCRIBE_MODEL = "test";
  assert.equal((await check({ listen: false })).dialogue, "unavailable");
  assert.equal((await check({ approximate: true })).visual, "partial");
  assert.equal((await check({ strips: [] })).visual, "unavailable");
  malformed = true;
  const failed = await check();
  assert.equal(failed.dialogue, "failed");
  assert.equal(failed.visual, "failed");
});
