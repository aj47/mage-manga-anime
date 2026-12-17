"use client";

import { useSyncExternalStore } from "react";
import type { Film, PageVersion, Project } from "../types";

/**
 * Projects live in localStorage. There are no accounts, and Mage keeps results on its CDN
 * for 30 days, so the browser only needs to remember scripts, request ids and URLs.
 */
const KEY = "koma.v1";
const MAX_PROJECTS = 12;

interface State {
  projects: Project[];
  activeId: string | null;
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
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the session still works from memory.
  }
  listeners.forEach((listener) => listener());
}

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

export function addProject(project: Project) {
  write({ projects: [project, ...read().projects].slice(0, MAX_PROJECTS), activeId: project.id });
}

export function openProject(id: string | null) {
  write({ ...read(), activeId: id });
}

export function removeProject(id: string) {
  const s = read();
  write({ projects: s.projects.filter((p) => p.id !== id), activeId: s.activeId === id ? null : s.activeId });
}

export function patchProject(id: string, change: (project: Project) => Project) {
  const s = read();
  write({ ...s, projects: s.projects.map((p) => (p.id === id ? change(p) : p)) });
}

export function patchVersion(projectId: string, versionId: string, change: Partial<PageVersion>) {
  patchProject(projectId, (p) => ({
    ...p,
    versions: p.versions.map((v) => (v.id === versionId ? { ...v, ...change } : v)),
  }));
}

export function patchFilm(projectId: string, versionId: string, change: Partial<Film>) {
  patchProject(projectId, (p) =>
    p.films[versionId] ? { ...p, films: { ...p.films, [versionId]: { ...p.films[versionId], ...change } } } : p,
  );
}

export const currentVersion = (p: Project) => p.versions.find((v) => v.id === p.currentVersionId);
