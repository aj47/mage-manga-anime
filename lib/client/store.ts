"use client";

import { useSyncExternalStore } from "react";
import type { PageVersion, Project } from "../types";

/**
 * Projects live in localStorage: scripts, request ids and URLs, since Mage keeps results on
 * its CDN for 30 days. With a Mage account connected, `sync.ts` also keeps them in the
 * account, so they open on any device; every change stamps `updatedAt` for that merge.
 */
const KEY = "koma.v2";

interface State {
  projects: Project[];
  activeId: string | null;
  unsaved?: boolean;
}

const EMPTY: State = { projects: [], activeId: null };
let state: State | undefined;
const listeners = new Set<() => void>();

function read(): State {
  if (state) return state;
  try {
    state = { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    state = EMPTY;
  }
  return state!;
}

function write(next: State) {
  state = { ...next, unsaved: undefined };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    state = { ...next, unsaved: true };
  }
  listeners.forEach((listener) => listener());
}

/** Told which projects changed or were removed, for the account sync. */
let changed: ((ids: string[], removed?: boolean) => void) | undefined;
export function onProjectsChanged(listener: typeof changed) {
  changed = listener;
}
const stamp = (p: Project): Project => ({ ...p, updatedAt: Math.max(Date.now(), (p.updatedAt ?? 0) + 1) });

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useStore = () => useSyncExternalStore(subscribe, read, () => EMPTY);

/** False on the server and during hydration, true after, so stored state never flashes in late. */
export const useHydrated = () =>
  useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

export const getProject = (id: string) => read().projects.find((p) => p.id === id);
export const getProjects = () => read().projects;

export function addProject(project: Project) {
  write({ projects: [stamp(project), ...read().projects], activeId: project.id });
  changed?.([project.id]);
}

export function openProject(id: string | null) {
  write({ ...read(), activeId: id });
}

export function removeProject(id: string) {
  const s = read();
  write({ projects: s.projects.filter((p) => p.id !== id), activeId: s.activeId === id ? null : s.activeId });
  changed?.([id], true);
}

export function patchProject(id: string, change: (project: Project) => Project) {
  const s = read();
  write({ ...s, projects: s.projects.map((p) => (p.id === id ? stamp(change(p)) : p)) });
  changed?.([id]);
}

/** A project as the account holds it: the project, or a dated marker where one was removed. */
export type Remote = Project | { id: string; deleted: true; updatedAt: number };

/**
 * Takes the account's copies of projects that are newer than this browser's, or missing
 * here, and drops projects removed on another device since they last changed here.
 * Returns the ids this browser has a newer copy of, to send back.
 */
export function mergeProjects(remote: Remote[]) {
  const s = read();
  const mine = new Map(s.projects.map((p) => [p.id, p]));
  const theirs = new Map(remote.map((p) => [p.id, p]));
  const newer = (other: Remote | undefined, p: Project) => !!other && (other.updatedAt ?? 0) > (p.updatedAt ?? 0);
  let projects = s.projects.flatMap((p) => {
    const other = theirs.get(p.id);
    if (!newer(other, p)) return [p];
    return "deleted" in other! ? [] : [other as Project];
  });
  const added = remote.filter((p): p is Project => !("deleted" in p) && !mine.has(p.id));
  if (added.length) projects = [...projects, ...added].sort((a, b) => b.createdAt - a.createdAt);
  if (projects.length !== s.projects.length || projects.some((p, i) => p !== s.projects[i]))
    write({ ...s, projects, activeId: projects.some((p) => p.id === s.activeId) ? s.activeId : null });
  return s.projects
    .filter((p) => {
      const other = theirs.get(p.id);
      return !p.example && (!other || (other.updatedAt ?? 0) < (p.updatedAt ?? 0));
    })
    .map((p) => p.id);
}

export function patchVersion(projectId: string, versionId: string, change: Partial<PageVersion>) {
  patchProject(projectId, (p) => ({
    ...p,
    versions: p.versions.map((v) => (v.id === versionId ? { ...v, ...change } : v)),
  }));
}

export const currentVersion = (p: Project) => p.versions.find((v) => v.id === p.currentVersionId);
