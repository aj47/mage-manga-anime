import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fixture from "../bakeoff/script.json";
import { DEFAULT_FILM_OPTIONS } from "../lib/film";
import { planFromScript } from "../lib/prompts";

test("access, validation, reservation replay, exhaustion and missing shared storage", async (t) => {
  const original = process.cwd();
  const temp = mkdtempSync(join(tmpdir(), "koma-test-"));
  t.after(() => {
    process.chdir(original);
    rmSync(temp, { recursive: true, force: true });
  });
  Object.assign(process.env, {
    MAGE_MOCK: "0",
    MAGE_API_KEY: "dummy",
    ACCESS_CODE: "test",
    DEMO_GEM_LIMIT: "322",
    UPSTASH_REDIS_REST_URL: "",
    UPSTASH_REDIS_REST_TOKEN: "",
    VERCEL: "",
  });
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    calls.push(new Headers(init.headers).get("Idempotency-Key")!);
    return Response.json({ request_id: "test", status: "queued" });
  });
  const { reserve } = await import("../lib/budget");
  const { POST: page } = await import("../app/api/page/route");
  const { POST: video } = await import("../app/api/video/route");
  process.chdir(temp);
  const req = (body: unknown, code = "test") =>
    new Request("https://example.org", { method: "POST", headers: { "x-access-code": code }, body: JSON.stringify(body) });
  const payload = { operation: crypto.randomUUID(), script: fixture.script, style: "shonen", cost: 0 };
  assert.equal((await page(req(payload, ""))).status, 401);
  assert.equal(
    (
      await video(
        req({
          ...payload,
          plan: planFromScript(fixture.script, "English"),
          options: DEFAULT_FILM_OPTIONS,
          keyframes: ["a"],
        }),
      )
    ).status,
    400,
  );
  assert.deepEqual(calls, []);
  assert.equal((await page(req(payload))).status, 200);
  assert.equal((await page(req(payload))).status, 200);
  assert.deepEqual(calls, [payload.operation, payload.operation]);
  assert.equal(await reserve(), 161);
  await assert.rejects(reserve(payload.operation, 180), /different settings/);
  const responses = await Promise.all([1, 2].map(() => page(req({ ...payload, operation: crypto.randomUUID() }))));
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  assert.equal(calls.length, 3);
  assert.equal(await reserve(), 0);
  process.env.VERCEL = "1";
  await assert.rejects(reserve(), /paused/);
  process.env.ACCESS_CODE = "";
  // Without a shared allowance a deployment is bring-your-own-key: a guest is asked to connect.
  const guest = await page(req(payload));
  assert.equal(guest.status, 401);
  assert.equal((await guest.json()).error.code, "connect");
});
