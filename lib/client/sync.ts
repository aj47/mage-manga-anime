"use client";

import type { Project } from "../types";
import { getProject, getProjects, mergeProjects, onProjectsChanged, type Remote } from "./store";

/**
 * Keeps this browser's scenes and the connected account's in step. On connecting, the two
 * are merged project by project, the newer copy winning, so scenes made before signing in
 * join the account. After that, each change is sent a moment later, at most every two
 * seconds per scene, since a render patches its project many times while it runs.
 */
const DELAY = 2000;
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let running = false;
let failed = false;
const listeners = new Set<() => void>();

export const syncFailed = () => failed;
export function onSyncState(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
function setFailed(value: boolean) {
  if (failed === value) return;
  failed = value;
  listeners.forEach((l) => l());
}

async function push(id: string) {
  const project = getProject(id);
  if (!project || project.example) return;
  const body: Project = { ...project, updatedAt: project.updatedAt ?? project.createdAt };
  const res = await fetch(`/api/library/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 401) return stopSync();
  if (!res.ok) throw new Error("save failed");
  const data = await res.json();
  // Another device saved a newer copy in the meantime: take it.
  if (data.newer) mergeProjects([data.newer]);
}

function schedule(id: string, removed?: boolean) {
  if (!running) return;
  clearTimeout(timers.get(id));
  if (removed) {
    timers.delete(id);
    void fetch(`/api/library/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => setFailed(true));
    return;
  }
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      push(id).then(
        () => setFailed(false),
        () => {
          setFailed(true);
          // Try again later; the local copy is safe meanwhile.
          setTimeout(() => schedule(id), 15_000);
        },
      );
    }, DELAY),
  );
}

export async function startSync() {
  if (running) return;
  running = true;
  onProjectsChanged((ids, removed) => ids.forEach((id) => schedule(id, removed)));
  try {
    const res = await fetch("/api/library");
    if (res.status === 401) return stopSync();
    if (!res.ok) throw new Error("load failed");
    const { projects } = (await res.json()) as { projects: Remote[] };
    const newer = mergeProjects(projects);
    // Push one at a time: a first sign-in may carry many scenes.
    for (const id of newer) await push(id);
    setFailed(false);
  } catch {
    setFailed(true);
  }
}

export function stopSync() {
  running = false;
  onProjectsChanged(undefined);
  timers.forEach((t) => clearTimeout(t));
  timers.clear();
}

/** Sends every pending change now, for example before the tab closes. */
export function flushSync() {
  if (!running) return;
  for (const [id, timer] of timers) {
    clearTimeout(timer);
    const project = getProject(id);
    if (project && !project.example)
      void fetch(`/api/library/${encodeURIComponent(id)}`, {
        method: "PUT",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...project, updatedAt: project.updatedAt ?? project.createdAt }),
      });
  }
  timers.clear();
}

export const localProjectCount = () => getProjects().filter((p) => !p.example).length;
