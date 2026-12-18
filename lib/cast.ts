import type { Character, Height } from "./types";

/** The fields of a character beyond the name, in the order they are written down. */
export const DETAILS = ["look", "outfit", "role", "personality", "voice"] as const;

const sentence = (text: string) => text.trim().replace(/[.!?]*$/, ".");

/** Everything about a character that a design sheet shows, as one description. */
export function appearance(character: Pick<Character, "look" | "outfit">) {
  const look = character.look.trim();
  const outfit = character.outfit?.trim();
  if (!outfit) return look;
  return look ? `${sentence(look)} Outfit: ${outfit}` : `Outfit: ${outfit}`;
}

const SCALE: Record<Height, string> = {
  short: " Short: clearly smaller than an average adult.",
  average: "",
  tall: " Tall: clearly taller than an average adult.",
};

/**
 * A character as a page or a frame draws them: the look, the outfit, and how tall they stand.
 * A design sheet shows one character alone, so height is only said where the cast shares a frame.
 */
export function drawn(character: Pick<Character, "look" | "outfit" | "height">) {
  const text = appearance(character);
  const scale = SCALE[character.height ?? "average"];
  return text ? sentence(text) + scale : scale.trim();
}

/** The drawn fields, for fingerprints. Fields left empty are left out, so older scenes keep theirs. */
export function drawnFields(character: Character) {
  return {
    name: character.name,
    look: character.look,
    ...(character.outfit?.trim() ? { outfit: character.outfit } : {}),
    ...(character.height && character.height !== "average" ? { height: character.height } : {}),
  };
}

/** A character with its text fields trimmed and the empty ones dropped. */
export function tidy<T extends Character>(character: T): T {
  const next: Record<string, unknown> = { ...character, name: character.name.trim(), look: character.look.trim() };
  for (const key of ["outfit", "role", "personality", "voice"] as const) {
    const value = character[key]?.trim();
    if (value) next[key] = value;
    else delete next[key];
  }
  if (!character.height) delete next.height;
  return next as T;
}

/** Keeps what the user wrote and fills the fields they left empty from what the director wrote. */
export function fill<T extends Character>(given: T, written?: Character): T {
  if (!written) return given;
  const next: Record<string, unknown> = { ...given };
  for (const key of DETAILS) if (!given[key]?.trim() && written[key]?.trim()) next[key] = written[key];
  return next as T;
}
