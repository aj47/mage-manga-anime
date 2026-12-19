import { AsyncLocalStorage } from "node:async_hooks";
import { reserve } from "./budget";
import type { Job, JobStatus } from "./types";

const BASE = "https://api.mage.space/v1";

/** MAGE_MOCK=1 swaps the network for canned results so the whole flow runs without gems. */
export const isMock = process.env.MAGE_MOCK === "1";

export class MageError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

interface MageRequest {
  request_id: string;
  status: JobStatus;
  billing?: { gems_charged?: number };
  result?: { url?: string; width?: number; height?: number } | null;
  error?: { code: string; message: string; reason?: string } | null;
}

/** The connected person's own Mage key, for the request being handled. Unset for guests. */
const ownKey = new AsyncLocalStorage<string>();

/** Runs `fn` with every Mage call made on the person's own key and charged to their gems. */
export const asUser = <T>(key: string, fn: () => T) => ownKey.run(key, fn);
export const onOwnKey = () => ownKey.getStore() !== undefined;
/** Runs `fn` on the deployment's own key, even inside a connected request. */
export const asDeployment = <T>(fn: () => T) => ownKey.exit(fn);

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const key = ownKey.getStore() ?? process.env.MAGE_API_KEY;
  if (!key) throw new MageError("unauthorized", "MAGE_API_KEY is not set.", 500);
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...init?.headers },
    cache: "no-store",
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = body?.error ?? {};
    throw new MageError(err.code ?? "internal_error", err.message ?? `Mage returned ${res.status}`, res.status);
  }
  return body as T;
}

function toJob(r: MageRequest): Job {
  return {
    id: r.request_id,
    status: r.status,
    url: r.result?.url,
    width: r.result?.width,
    height: r.result?.height,
    gems: r.billing?.gems_charged,
    error: r.error ? { code: r.error.code, message: explain(r.error) } : undefined,
  };
}

/** Turns Mage's error codes into a sentence a user can act on. */
export function explain(error: { code: string; message?: string; reason?: string }) {
  switch (error.code) {
    case "content_blocked":
      return `The model's content filter blocked this${error.reason && error.reason !== "unspecified" ? ` (${error.reason})` : ""}. Try rewording the scene.`;
    case "insufficient_gems":
      return onOwnKey() ? "Your Mage account is out of gems." : "The demo has run out of Mage gems.";
    case "unauthorized":
      return onOwnKey() ? "Mage did not accept your API key. Connect again with a current key." : (error.message ?? "Unauthorized.");
    case "payment_required":
      return "The Mage API key on this deployment is not active yet.";
    case "too_many_requests":
      return "Too many generations are running at once. Try again in a moment.";
    default:
      return error.message ?? "The generation failed. Try again.";
  }
}

/**
 * Starts a generation. Mage answers 202 at once with a request id; the result is read later
 * with `getJob`. The idempotency key makes a retried submit return the original request
 * instead of charging twice.
 */
export async function submit(
  kind: "image" | "video" | "audio",
  architecture: string,
  body: Record<string, unknown>,
  operation: string,
  cost: number,
  mockFrame?: number,
): Promise<Job> {
  if (isMock) return { id: `mock_${kind}_${Date.now()}_${operation}_${mockFrame ?? 0}`, status: "queued" };
  // The shared allowance only limits the deployment's own key. A connected account pays its own way.
  if (!onOwnKey()) await reserve(operation, cost);
  const r = await call<MageRequest>(`/${architecture}/generate`, {
    method: "POST",
    headers: { "Idempotency-Key": operation },
    body: JSON.stringify(body),
  });
  return toJob(r);
}

export async function getJob(id: string): Promise<Job> {
  if (id.startsWith("mock_")) return mockJob(id);
  if (isMock) throw new MageError("mock", "This request belongs to a live session.", 409);
  return toJob(await call<MageRequest>(`/requests/${encodeURIComponent(id)}/status`));
}

function mockJob(id: string): Job {
  const [, kind, startedAt, , frame] = id.split("_");
  const elapsed = Date.now() - Number(startedAt);
  const takes = kind === "video" ? 12_000 : 4_000;
  if (elapsed < takes) return { id, status: elapsed < 1500 ? "queued" : "in_progress" };
  return kind === "video" || kind === "audio"
    ? { id, status: "completed", url: "/gallery/storm/film.mp4", width: 1280, height: 720, gems: 0 }
    : {
        id,
        status: "completed",
        url: /^[1-5]$/.test(frame) ? `/mock/frame-${frame}.jpg` : "/gallery/storm/page.jpg",
        width: 1024,
        height: 1536,
        gems: 0,
      };
}

/**
 * Saves a voice clip on the Mage account as an audio reference, which a video prompt can
 * then mention by `@handle` so a character is voiced from the clip. Handles are shared
 * across Mage, so this one is random. `replace` is an earlier clip to remove.
 */
export async function saveVoice(name: string, audio: string, replace?: string) {
  if (isMock) return { id: "mock", handle: "kv-mock" };
  const handle = "kv" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const saved = await call<{ id: string; handle: string }>("/references", {
    method: "POST",
    body: JSON.stringify({ name: `Koma voice: ${name}`.slice(0, 50), kind: "audio", handle, audio, description: "A character voice sample made in Koma." }),
  });
  // The old clip is only in the way; failing to remove it changes nothing for the user.
  if (replace) await call(`/references/${encodeURIComponent(replace)}`, { method: "DELETE" }).catch(() => undefined);
  return { id: saved.id, handle: saved.handle };
}

/** The gems the key in use can spend. */
export async function balance(): Promise<number> {
  return (await call<{ gems: { balance: number } }>("/account")).gems.balance;
}

/** A character saved in the person's Mage account: a permanent portrait, a handle, optionally a voice. */
export interface MageCharacter {
  id: string;
  handle: string;
  name: string;
  description: string | null;
  image_url: string;
  voice_url: string | null;
  created_at: string;
}

export async function listCharacters(limit = 60): Promise<MageCharacter[]> {
  const found: MageCharacter[] = [];
  let cursor: string | null = null;
  do {
    const page: { data: MageCharacter[]; next_cursor: string | null } = await call(
      "/characters" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
    );
    found.push(...page.data);
    cursor = page.next_cursor;
  } while (cursor && found.length < limit);
  return found.slice(0, limit);
}

/** Saving a character costs no gems (checked 2026-12-19). Mage derives a unique handle from the name. */
export async function createCharacter(input: { name: string; image: string; description?: string }) {
  return call<MageCharacter>("/characters", { method: "POST", body: JSON.stringify(input) });
}

export async function deleteCharacter(id: string) {
  const key = ownKey.getStore() ?? process.env.MAGE_API_KEY;
  const res = await fetch(`${BASE}/characters/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${key}` },
    cache: "no-store",
  });
  if (!res.ok && res.status !== 404) throw new MageError("internal_error", `Mage returned ${res.status}`, res.status);
}
