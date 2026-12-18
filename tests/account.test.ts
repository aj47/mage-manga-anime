import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Project } from "../lib/types";

const cookieOf = (setCookie: string | null) => setCookie!.split(";")[0];

test("a connected Mage account: sealed key, own gems, a private library and job fallback", async (t) => {
  const original = process.cwd();
  const temp = mkdtempSync(join(tmpdir(), "koma-account-"));
  process.chdir(temp);
  t.after(() => {
    process.chdir(original);
    rmSync(temp, { recursive: true, force: true });
  });
  Object.assign(process.env, {
    MAGE_MOCK: "0",
    MAGE_API_KEY: "deployment_key",
    ACCESS_CODE: "test",
    DEMO_GEM_LIMIT: "1",
    UPSTASH_REDIS_REST_URL: "",
    UPSTASH_REDIS_REST_TOKEN: "",
    VERCEL: "",
    SESSION_SECRET: "",
  });

  const seen: { url: string; key: string | null }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit = {}) => {
    const key = new Headers(init.headers).get("Authorization");
    seen.push({ url: String(url), key });
    if (String(url).endsWith("/account"))
      return key === "Bearer mage_sk_person_one" || key === "Bearer mage_sk_person_two"
        ? Response.json({ gems: { balance: 5000 } })
        : Response.json({ error: { code: "unauthorized", message: "bad key" } }, { status: 401 });
    if (String(url).includes("/requests/demo_job/status"))
      return key === "Bearer deployment_key"
        ? Response.json({ request_id: "demo_job", status: "completed", result: { url: "https://cdn.mage.space/x.jpg" } })
        : Response.json({ error: { code: "not_found", message: "no" } }, { status: 404 });
    return Response.json({ request_id: "own_job", status: "queued" });
  });

  const me = await import("../app/api/me/route");
  const { sessionOf } = await import("../lib/session");

  // A wrong key is refused before anything is stored.
  const refused = await me.POST(new Request("http://x/api/me", { method: "POST", body: JSON.stringify({ key: "mage_sk_wrong_key" }) }));
  assert.equal(refused.status, 401);
  assert.equal(refused.headers.get("Set-Cookie"), null);

  const connected = await me.POST(
    new Request("http://x/api/me", { method: "POST", body: JSON.stringify({ key: "mage_sk_person_one" }) }),
  );
  assert.equal(connected.status, 200);
  const cookie = cookieOf(connected.headers.get("Set-Cookie"));
  assert(!cookie.includes("mage_sk_person_one"), "the key never appears in the cookie in the clear");
  const session = sessionOf(new Request("http://x", { headers: { cookie } }));
  assert.equal(session?.key, "mage_sk_person_one");
  // A tampered cookie is no session at all.
  assert.equal(sessionOf(new Request("http://x", { headers: { cookie: cookie.slice(0, -3) + "AAA" } })), null);

  // Generating needs no access code and is not held to the demo allowance of 1 gem.
  const cast = await import("../app/api/cast/route");
  const body = JSON.stringify({ operation: crypto.randomUUID(), name: "Mira", look: "A tall courier in a red coat" });
  const guest = await cast.POST(new Request("http://x/api/cast", { method: "POST", body }));
  assert.equal(guest.status, 401, "a guest without the code is still locked out");
  const own = await cast.POST(new Request("http://x/api/cast", { method: "POST", body, headers: { cookie } }));
  assert.equal(own.status, 200);
  assert.equal(seen.at(-1)!.key, "Bearer mage_sk_person_one", "the generation is charged to the person's own key");

  // A job started on the demo key before connecting is still readable with the code.
  const jobs = await import("../app/api/jobs/[id]/route");
  const ctx = { params: Promise.resolve({ id: "demo_job" }) } as never;
  const read = await jobs.GET(new Request("http://x/api/jobs/demo_job", { headers: { cookie, "x-access-code": "test" } }), ctx);
  assert.equal((await read.json()).status, "completed");
  const without = await jobs.GET(new Request("http://x/api/jobs/demo_job", { headers: { cookie } }), ctx);
  assert.equal(without.status, 404, "without the code the demo key is not tried");

  // The library: newer copies win, older ones are refused, and accounts do not see each other.
  const one = await import("../app/api/library/route");
  const item = await import("../app/api/library/[id]/route");
  const scene = (updatedAt: number) =>
    ({ id: "abc123", idea: "storm", style: "shonen", versions: [], films: {}, createdAt: 1, updatedAt }) satisfies Project;
  const save = (p: Project, c = cookie) =>
    item.PUT(new Request("http://x/api/library/abc123", { method: "PUT", body: JSON.stringify(p), headers: { cookie: c } }));
  const first = await (await save(scene(10))).json();
  assert.equal(first.saved, true, JSON.stringify(first));
  const stale = await (await save(scene(5))).json();
  assert.equal(stale.saved, false);
  assert.equal(stale.newer.updatedAt, 10);
  const listed = await (await one.GET(new Request("http://x/api/library", { headers: { cookie } }))).json();
  assert.deepEqual(
    listed.projects.map((p: Project) => p.id),
    ["abc123"],
  );
  const other = cookieOf(
    (
      await me.POST(new Request("http://x/api/me", { method: "POST", body: JSON.stringify({ key: "mage_sk_person_two" }) }))
    ).headers.get("Set-Cookie"),
  );
  const theirs = await (await one.GET(new Request("http://x/api/library", { headers: { cookie: other } }))).json();
  assert.deepEqual(theirs.projects, []);
  // Removing leaves a dated marker, so an older copy from another device is refused.
  await item.DELETE(new Request("http://x/api/library/abc123", { method: "DELETE", headers: { cookie } }));
  const marker = (await (await one.GET(new Request("http://x/api/library", { headers: { cookie } }))).json()).projects[0];
  assert.equal(marker.deleted, true);
  assert.equal((await (await save(scene(15))).json()).saved, false);
  const signedOut = await one.GET(new Request("http://x/api/library"));
  assert.equal(signedOut.status, 401);
  const mismatch = await item.PUT(
    new Request("http://x/api/library/other", { method: "PUT", body: JSON.stringify(scene(20)), headers: { cookie } }),
  );
  assert.equal(mismatch.status, 400, "a scene can only be saved under its own id");
});

test("merging the account's scenes with this browser's keeps the newer copy of each", async () => {
  const { addProject, getProject, getProjects, mergeProjects } = await import("../lib/client/store");
  const base = { style: "shonen", versions: [], films: {}, createdAt: 1 };
  addProject({ ...base, id: "here-only", idea: "a" });
  addProject({ ...base, id: "both", idea: "old here" });
  const local = getProject("both")!;
  const toSend = mergeProjects([
    { ...base, id: "both", idea: "newer there", updatedAt: local.updatedAt! + 1000 },
    { ...base, id: "there-only", idea: "c", updatedAt: 5 },
  ]);
  assert.equal(getProject("both")!.idea, "newer there");
  assert(getProject("there-only"));
  assert.deepEqual(toSend, ["here-only"]);
  assert.equal(getProjects().length, 3);
  // An older copy from the account changes nothing here.
  const again = mergeProjects([{ ...base, id: "here-only", idea: "stale", updatedAt: 1 }]);
  assert.equal(getProject("here-only")!.idea, "a");
  assert(again.includes("here-only"));
  // A scene removed on another device goes, unless it changed here after the removal.
  const kept = getProject("here-only")!;
  mergeProjects([
    { id: "both", deleted: true, updatedAt: getProject("both")!.updatedAt! + 1 },
    { id: "here-only", deleted: true, updatedAt: kept.updatedAt! - 1 },
    { id: "never-here", deleted: true, updatedAt: 9 },
  ]);
  assert.equal(getProject("both"), undefined);
  assert(getProject("here-only"));
  assert.equal(getProject("never-here"), undefined);
});
