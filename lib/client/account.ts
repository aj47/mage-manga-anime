"use client";

import { useSyncExternalStore } from "react";
import type { AccountCharacter } from "../types";
import { ApiError } from "./api";
import { startSync, stopSync } from "./sync";

/** The Mage account this browser is connected to, if any, and its saved characters. */
export interface Account {
  checked: boolean;
  connected: boolean;
  canConnect: boolean;
  library: boolean;
  gems: number | null;
  expired?: boolean;
  characters: AccountCharacter[];
}

let state: Account = { checked: false, connected: false, canConnect: false, library: false, gems: null, characters: [] };
const listeners = new Set<() => void>();
function set(change: Partial<Account>) {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
}
const SERVER: Account = state;
export const useAccount = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => SERVER,
  );
export const getAccount = () => state;

async function json<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error?.code ?? "error", data?.error?.message ?? "Something went wrong.");
  return data as T;
}

export async function refreshAccount() {
  try {
    const me = await json<Omit<Account, "characters" | "checked">>(await fetch("/api/me", { cache: "no-store" }));
    const was = state.connected;
    set({ ...me, gems: me.gems ?? null, checked: true });
    if (me.connected && !was) {
      if (me.library) void startSync();
      void loadCharacters();
    }
    if (!me.connected && was) {
      stopSync();
      set({ characters: [] });
    }
  } catch {
    set({ checked: true });
  }
}

export async function loadCharacters() {
  if (!state.connected) return;
  try {
    const { characters } = await json<{ characters: AccountCharacter[] }>(await fetch("/api/characters", { cache: "no-store" }));
    set({ characters });
  } catch {
    /* The cast picker falls back to characters from this browser's scenes. */
  }
}

export async function connect(key: string) {
  await json(
    await fetch("/api/me", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) }),
  );
  await refreshAccount();
  window.dispatchEvent(new Event("koma:allowance"));
}

export async function disconnect() {
  await fetch("/api/me", { method: "DELETE" });
  stopSync();
  set({ connected: false, gems: null, characters: [] });
  window.dispatchEvent(new Event("koma:allowance"));
}

/** Saves a character to the Mage account. Its portrait is kept for good, free of charge. */
export async function saveCharacter(input: { name: string; look: string; voice?: string; image: string }) {
  const { character } = await json<{ character: AccountCharacter }>(
    await fetch("/api/characters", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }),
  );
  set({ characters: [character, ...state.characters.filter((c) => c.id !== character.id)] });
  return character;
}

export async function forgetCharacter(id: string) {
  await json(await fetch(`/api/characters/${id}`, { method: "DELETE" }));
  set({ characters: state.characters.filter((c) => c.id !== id) });
}

/** A look for a character made in the Mage app, read from its portrait once. */
export async function lookFor(id: string) {
  const { look } = await json<{ look: string }>(await fetch(`/api/characters/${id}`, { method: "POST" }));
  set({ characters: state.characters.map((c) => (c.id === id ? { ...c, look } : c)) });
  return look;
}
