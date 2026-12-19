import { appearance } from "@/lib/cast";
import { z } from "zod";
import { describeCharacter } from "@/lib/director";
import { fail, signedIn } from "@/lib/http";
import { get, put, remove } from "@/lib/library";
import { deleteCharacter, listCharacters } from "@/lib/mage";
import type { CharacterNotes } from "@/lib/types";

export const maxDuration = 60;

const Id = z.uuid();
const idOf = (request: Request) => decodeURIComponent(new URL(request.url).pathname.split("/").pop() ?? "");

/**
 * Writes a look for a character made in the Mage app, which has a portrait but no
 * description Koma can cast from. Read once from the portrait, then kept. Costs no gems.
 */
export const POST = signedIn(async ({ user }, request) => {
  const id = idOf(request);
  if (!Id.safeParse(id).success) return fail(400, "invalid_request", "Unknown character.");
  const known = await get<CharacterNotes>(user, "characters", id);
  if (known?.look) return { look: known.look };
  const character = (await listCharacters(200)).find((c) => c.id === id);
  if (!character) return fail(404, "not_found", "That character is no longer in your Mage account.");
  const look = character.description?.trim() || appearance(await describeCharacter(character.image_url)).slice(0, 800);
  await put(user, "characters", id, { ...known, id, look } satisfies CharacterNotes);
  return { look };
});

/** Removes a character from the person's Mage account. Scenes it was cast in keep their copy. */
export const DELETE = signedIn(async ({ user }, request) => {
  const id = idOf(request);
  if (!Id.safeParse(id).success) return fail(400, "invalid_request", "Unknown character.");
  await deleteCharacter(id);
  await remove(user, "characters", id);
  return { removed: true };
});
