// Requires a production build. This process starts its own loopback-only mock server.
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { DEFAULT_FILM_OPTIONS as options } from "../lib/film";
import { ScriptSchema } from "../lib/types";
import { GALLERY, galleryMedia } from "../lib/gallery";

async function smoke() {
  const port = String(35000 + Math.floor(Math.random() * 15000));
  const base = "http://127.0.0.1:" + port;
  const code = crypto.randomUUID();
  const server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", port],
    {
      env: {
        ...process.env,
        MAGE_MOCK: "1",
        ACCESS_CODE: code,
        MAGE_API_KEY: "",
        DIRECTOR_BASE_URL: "http://127.0.0.1:1",
        DIRECTOR_API_KEY: "",
        UPSTASH_REDIS_REST_URL: "",
        UPSTASH_REDIS_REST_TOKEN: "",
      },
      stdio: "inherit",
    },
  );
  const headers = { "x-access-code": code, "content-type": "application/json" };
  const request = async (path: string, body?: unknown) => {
    const res = await fetch(base + "/api/" + path, {
      headers,
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    assert.equal(res.status, 200, path);
    return res.json();
  };
  const job = async (id: string) => {
    assert.match(id, /^mock_/);
    for (let n = 0; n < 35; n++) {
      const j = await request("jobs/" + id);
      if (j.status === "completed") return j.url as string;
      await wait(500);
    }
    throw new Error("Mock job timed out");
  };
  try {
    for (let i = 0; i < 80; i++) {
      if (server.exitCode !== null) throw new Error("Local server failed");
      if (
        await fetch(base + "/")
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await wait(150);
    }
    assert.deepEqual(await request("account"), { mock: true });
    assert.deepEqual(await (await fetch(base + "/api/account")).json(), { locked: true });
    assert.equal((await fetch(base + "/api/script", { method: "POST", body: "{}" })).status, 401);
    for (const scene of GALLERY)
      for (const path of Object.values(galleryMedia(scene.slug))) {
        const res = await fetch(base + path, { method: "HEAD" });
        assert.equal(res.status, 200);
        assert(Number(res.headers.get("content-length")) > 1000);
      }
    console.log("Guest access and 15 gallery assets OK");
    const style = "shonen";
    const script = ScriptSchema.parse((await request("script", { style, idea: GALLERY[0].idea })).script);
    const pageUrl = await job((await request("page", { style, script, operation: crypto.randomUUID() })).requestId);
    const keyframes = await Promise.all(
      script.panels.map(async (_, index) =>
        job(
          (
            await request("keyframes", {
              script,
              style,
              pageUrl,
              index,
              format: options.format,
              operation: crypto.randomUUID(),
            })
          ).requestId,
        ),
      ),
    );
    assert.equal(new Set(keyframes).size, script.panels.length);
    const { plan } = await request("plan", { style, script, pageUrl, keyframes, options });
    assert.equal(plan.shots.length, script.panels.length);
    console.log("Page, five frames and plan OK");
    const filmUrl = await job(
      (await request("video", { plan, style, keyframes, options, operation: crypto.randomUUID() })).requestId,
    );
    for (const path of [pageUrl, ...keyframes, filmUrl]) {
      const res = await fetch(base + path);
      assert.equal(res.status, 200);
      assert((await res.arrayBuffer()).byteLength > 1000);
    }
    const check = await request("check", {
      filmUrl,
      plan,
      listen: true,
      strips: [],
      starts: keyframes.map((_, i) => 3 * i),
      approximate: true,
    });
    assert.equal(check.visual, "unavailable");
    assert.equal(check.dialogue, "unavailable");
    console.log("Video, media downloads and unavailable review OK");
  } finally {
    if (server.exitCode === null) {
      const exit = once(server, "exit");
      server.kill("SIGTERM");
      await exit;
    }
  }
}
void smoke();
