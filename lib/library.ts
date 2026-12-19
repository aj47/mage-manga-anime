import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * A connected account's library: its scenes (whole projects, as the browser keeps them) and
 * what Koma knows about its saved Mage characters beyond what Mage stores (the full look and
 * the voice). Deployments use the Upstash Redis the demo allowance already needs. Local
 * development without Redis keeps one file per account in `.koma-library/`.
 */
const endpoint = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;
const namespace = createHash("sha256")
  .update(process.env.DEMO_BUDGET_ID || "koma")
  .digest("hex")
  .slice(0, 12);

export type Shelf = "projects" | "characters";
export class LibraryError extends Error {}

export const libraryAvailable = () => Boolean((endpoint && token) || !process.env.VERCEL);

const redisKey = (user: string, shelf: Shelf) => `koma:lib:${namespace}:${user}:${shelf}`;

async function redis(command: (string | number)[]) {
  const res = await fetch(endpoint!, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || "error" in data) throw new LibraryError("The library could not be reached.");
  return data.result;
}

type Local = Record<Shelf, Record<string, string>>;
const dir = () => join(process.cwd(), ".koma-library");
const file = (user: string) => join(dir(), user.replace(/[^a-f0-9]/g, "") + ".json");
function readLocal(user: string): Local {
  const f = file(user);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : { projects: {}, characters: {} };
}
function writeLocal(user: string, data: Local) {
  mkdirSync(dir(), { recursive: true });
  writeFileSync(file(user) + ".tmp", JSON.stringify(data), { mode: 0o600 });
  renameSync(file(user) + ".tmp", file(user));
}

function backend() {
  if (endpoint && token) return "redis" as const;
  if (!process.env.VERCEL) return "file" as const;
  throw new LibraryError("Saving to your account needs the shared store to be configured.");
}

export async function list<T>(user: string, shelf: Shelf): Promise<T[]> {
  let values: string[];
  if (backend() === "redis") {
    const flat: string[] = (await redis(["HGETALL", redisKey(user, shelf)])) ?? [];
    values = flat.filter((_, i) => i % 2 === 1);
  } else values = Object.values(readLocal(user)[shelf] ?? {});
  return values.flatMap((v) => {
    try {
      return [JSON.parse(v) as T];
    } catch {
      return [];
    }
  });
}

export async function get<T>(user: string, shelf: Shelf, id: string): Promise<T | null> {
  const raw = backend() === "redis" ? await redis(["HGET", redisKey(user, shelf), id]) : readLocal(user)[shelf]?.[id];
  return raw ? (JSON.parse(raw) as T) : null;
}

export async function put(user: string, shelf: Shelf, id: string, value: unknown) {
  const raw = JSON.stringify(value);
  if (backend() === "redis") return void (await redis(["HSET", redisKey(user, shelf), id, raw]));
  const data = readLocal(user);
  (data[shelf] ??= {})[id] = raw;
  writeLocal(user, data);
}

export async function remove(user: string, shelf: Shelf, id: string) {
  if (backend() === "redis") return void (await redis(["HDEL", redisKey(user, shelf), id]));
  const data = readLocal(user);
  delete data[shelf]?.[id];
  writeLocal(user, data);
}
