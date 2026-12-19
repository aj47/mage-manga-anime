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
  /** Saved characters the user removed from the first screen, by `characterKey`. Their scenes are kept. */
  forgotten?: string[];
  /**
   * Voice samples, by `voiceKey`: a character's name and how they are said to sound. Kept
   * apart from any one scene, so the same character has the same voice on every page.
   */
  voices?: Record<string, VoiceSample>;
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

// Another tab of the app writes to the same storage. Without this, a tab left open would
// keep its older copy and overwrite the other tab's scenes with its next change.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => {
    if (event.key !== KEY) return;
    state = undefined;
    listeners.forEach((listener) => listener());
  });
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

/** Adds a project and opens it. A page written in the background is added without leaving the open one. */
export function addProject(project: Project, open = true) {
  const s = read();
  write({ ...s, projects: [stamp(project), ...s.projects], activeId: open ? project.id : s.activeId });
  changed?.([project.id]);
}

export function openProject(id: string | null) {
  write({ ...read(), activeId: id });
}

export function removeProject(id: string) {
  const s = read();
  write({ ...s, projects: s.projects.filter((p) => p.id !== id), activeId: s.activeId === id ? null : s.activeId });
  changed?.([id], true);
}

/** A few seconds of a character speaking, and the clip saved on Mage that films voice them from. */
export interface VoiceSample {
  status: "pending" | "ready" | "failed";
  requestId: string;
  /** The line the sample speaks. */
  line: string;
  url?: string;
  /** The saved clip on Mage: what a film prompt mentions, and what to remove when it is replaced. */
  handle?: string;
  reference?: string;
  error?: string;
}

/** What a voice sample belongs to: this character sounding this way. Change either and it is another voice. */
export const voiceKey = (name: string, voice: string) => name.trim().toLowerCase() + "|" + voice.trim().toLowerCase();

export const getVoice = (name: string, voice?: string) => (voice?.trim() ? read().voices?.[voiceKey(name, voice)] : undefined);

export function setVoice(key: string, sample: VoiceSample) {
  const s = read();
  write({ ...s, voices: { ...s.voices, [key]: sample } });
}

/** Stops offering a saved character on the first screen. The scenes they are in are untouched. */
export function forgetCharacter(key: string) {
  const s = read();
  write({ ...s, forgotten: [...new Set([...(s.forgotten ?? []), key])] });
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
