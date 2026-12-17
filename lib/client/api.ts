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

const CODE_KEY = "koma.code";

/** Set by the access dialog. Resolves with the code the user typed, or null if they closed it. */
let askForCode: (() => Promise<string | null>) | undefined;
export function onAccessCodeNeeded(ask: typeof askForCode) {
  askForCode = ask;
}

export async function post<T>(path: string, body: unknown, retried = false): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-access-code": localStorage.getItem(CODE_KEY) ?? "" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401 && data?.error?.code === "locked" && !retried && askForCode) {
    const code = await askForCode();
    if (code) {
      localStorage.setItem(CODE_KEY, code);
      return post(path, body, true);
    }
  }
  if (!res.ok) throw new ApiError(data?.error?.code ?? "error", data?.error?.message ?? "Something went wrong.");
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
  let misses = 0;
  while (Date.now() < deadline) {
    await sleep(delay + Math.random() * 500);
    delay = Math.min(delay * 1.5, cap);
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(id)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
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
