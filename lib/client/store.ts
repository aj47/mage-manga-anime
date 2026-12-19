"use client";

import { useSyncExternalStore } from "react";
import type { PageVersion, Project } from "../types";

/**
 * Projects live in localStorage. There are no accounts, and Mage keeps results on its CDN
 * for 30 days, so the browser only needs to remember scripts, request ids and URLs.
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
  write({ ...s, projects: [project, ...s.projects], activeId: open ? project.id : s.activeId });
}

export function openProject(id: string | null) {
  write({ ...read(), activeId: id });
}

export function removeProject(id: string) {
  const s = read();
  write({ ...s, projects: s.projects.filter((p) => p.id !== id), activeId: s.activeId === id ? null : s.activeId });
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
  write({ ...s, projects: s.projects.map((p) => (p.id === id ? change(p) : p)) });
}

export function patchVersion(projectId: string, versionId: string, change: Partial<PageVersion>) {
  patchProject(projectId, (p) => ({
    ...p,
    versions: p.versions.map((v) => (v.id === versionId ? { ...v, ...change } : v)),
  }));
}

export const currentVersion = (p: Project) => p.versions.find((v) => v.id === p.currentVersionId);
