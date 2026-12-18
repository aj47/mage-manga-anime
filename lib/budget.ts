import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const limit = Number(process.env.DEMO_GEM_LIMIT ?? (process.env.VERCEL ? 30000 : 0));
const endpoint = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;
const namespace = createHash("sha256")
  .update(process.env.DEMO_BUDGET_ID || "koma")
  .digest("hex")
  .slice(0, 20);
const key = "koma:budget:" + namespace;
export function previewOnly() {
  return Boolean(
    process.env.VERCEL &&
      process.env.MAGE_MOCK !== "1" &&
      (!process.env.ACCESS_CODE || !endpoint || !token || !Number.isSafeInteger(limit) || limit <= 0),
  );
}
export class BudgetError extends Error {}

// Reserve the server estimate exactly once per intended purchase, even across
// parallel functions. An ambiguous upstream response keeps its reservation.
const reserveScript = `
local spent = tonumber(redis.call("HGET",KEYS[1],"spent") or 0)
local previous = redis.call("HGET",KEYS[1],ARGV[1])
if previous then
  if previous ~= ARGV[2] then return -2 end
  return spent
end
local cost = tonumber(ARGV[2])
if spent + cost > tonumber(ARGV[3]) then return -1 end
if cost > 0 then redis.call("HSET",KEYS[1],ARGV[1],cost,"spent",spent+cost) end
return spent+cost`;

// Local development runs in one Node process. Deployed instances require a
// shared atomic store, never an in-memory counter or a per-instance file.
function localReserve(id: string, cost: number) {
  const file = join(process.cwd(), ".koma-budget-" + namespace + ".json");
  const ledger: Record<string, number> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const spent = Object.values(ledger).reduce((s, n) => s + n, 0);
  if (Object.hasOwn(ledger, id)) return ledger[id] === cost ? spent : -2;
  if (spent + cost > limit) return -1;
  if (cost) {
    ledger[id] = cost;
    writeFileSync(file + ".tmp", JSON.stringify(ledger), { mode: 0o600 });
    renameSync(file + ".tmp", file);
  }
  return spent + cost;
}

export async function reserve(id = "balance", cost = 0): Promise<number | null> {
  if (process.env.MAGE_MOCK === "1") return null;
  if (limit === 0 && !process.env.VERCEL) return null;
  if (!Number.isSafeInteger(limit) || limit <= 0 || !Number.isSafeInteger(cost) || cost < 0)
    throw new BudgetError("The demo allowance is not configured.");
  let spent: number;
  if (endpoint && token) {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(["EVAL", reserveScript, 1, key, id, cost, limit]),
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    const data = await res.json();
    if (!res.ok || !Number.isSafeInteger(data.result)) throw new BudgetError("Cannot verify the demo allowance.");
    spent = data.result;
  } else if (!process.env.VERCEL && !endpoint && !token) spent = localReserve(id, cost);
  else throw new BudgetError("Generation is paused until the demo allowance is connected.");
  if (spent === -2) throw new BudgetError("This operation was already submitted with different settings.");
  if (spent < 0) throw new BudgetError("This exceeds the remaining demo allowance. Try one take or a lower-cost model.");
  return Math.max(0, limit - spent);
}
