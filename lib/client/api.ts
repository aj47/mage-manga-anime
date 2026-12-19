"use client";

import type { Job } from "../types";

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

let prompt: Promise<string | null> | undefined;
const CODE_KEY = "koma.code";
let session: string | undefined;
export function accessHeaders() {
  let code = session;
  try {
    code ??= localStorage.getItem(CODE_KEY) ?? "";
  } catch {
    /* Private session */
  }
  return { "x-access-code": code ?? "" };
}
async function unlock() {
  if (!askForCode) return false;
  prompt ??= askForCode().finally(() => {
    prompt = undefined;
  });
  const code = await prompt;
  if (!code) return false;
  session = code;
  try {
    localStorage.setItem(CODE_KEY, code);
  } catch {
    /* In memory only */
  }
  window.dispatchEvent(new Event("koma:allowance"));
  return true;
}

/** Set by the access dialog. Resolves with the code the user typed, or null if they closed it. */
let askForCode: (() => Promise<string | null>) | undefined;
export function onAccessCodeNeeded(ask: typeof askForCode) {
  askForCode = ask;
}

export async function post<T>(path: string, body: unknown, retried = false): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...accessHeaders() },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401 && data?.error?.code === "locked" && !retried && askForCode) {
    if (await unlock()) return post(path, body, true);
  }
  // On a bring-your-own-key deployment a guest is asked to connect their Mage account.
  if (res.status === 401 && data?.error?.code === "connect") window.dispatchEvent(new Event("koma:connect"));
  if (!res.ok || !data) throw new ApiError(data?.error?.code ?? "error", data?.error?.message ?? "Something went wrong.");
  if (data?.requestId) window.dispatchEvent(new Event("koma:allowance"));
  return data as T;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Polls a generation until it is final, on the schedule Mage documents: start at 2s for
 * images and 5s for video, grow 1.5x each read, cap the gap, add jitter.
 * A few failed reads in a row are tolerated so a network blip does not lose a paid result.
 */
export async function waitForJob(id: string, kind: "image" | "video"): Promise<Job> {
  let delay = kind === "image" ? 2000 : 5000;
  const cap = kind === "image" ? 5000 : 12000;
  const deadline = Date.now() + (kind === "image" ? 6 : 25) * 60_000;
  let misses = 0,
    asked = false;
  while (Date.now() < deadline) {
    await sleep(delay + Math.random() * 500);
    delay = Math.min(delay * 1.5, cap);
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(id)}`, { headers: accessHeaders() });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401 && data?.error?.code === "locked" && !asked) {
          asked = true;
          if (await unlock()) continue;
        }
        if (res.status === 404 || res.status === 401) throw new ApiError(data?.error?.code, data?.error?.message);
        throw new Error("retry");
      }
      misses = 0;
      const job = data as Job;
      if (job.status === "completed" || job.status === "failed" || job.status === "cancelled") return job;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (++misses > 8) throw new ApiError("network", "Lost the connection while waiting. Reload to pick it back up.");
    }
  }
  throw new ApiError("timeout", "This is taking far longer than it should. Try again.");
}

export function downloadUrl(url: string, name: string) {
  // Mock results are same-origin files; real ones go through the proxy to get a filename.
  return url.startsWith("/") ? url : `/api/download?url=${encodeURIComponent(url)}&name=${encodeURIComponent(name)}`;
}
