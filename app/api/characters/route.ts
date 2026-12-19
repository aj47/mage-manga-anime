import { z } from "zod";
import { fail, signedIn } from "@/lib/http";
import { libraryAvailable, list, put } from "@/lib/library";
import { createCharacter, isMock, listCharacters } from "@/lib/mage";
import type { AccountCharacter, CharacterNotes } from "@/lib/types";

/**
 * The connected account's Mage characters, including ones made in the Mage app. Their
 * portraits are stored by Mage permanently, so they can be cast in any later scene.
 */
export const GET = signedIn(async ({ user }) => {
  if (isMock) return { characters: [] };
  const [characters, notes] = await Promise.all([listCharacters(), libraryAvailable() ? list<CharacterNotes>(user, "characters") : []]);
  const byId = new Map(notes.map((n) => [n.id, n]));
  return {
    characters: characters.map(
      (c): AccountCharacter => ({
        id: c.id,
        handle: c.handle,
        name: c.name,
        look: byId.get(c.id)?.look ?? c.description ?? "",
        voice: byId.get(c.id)?.voice,
        url: c.image_url,
        hasVoiceClip: !!c.voice_url,
      }),
    ),
  };
});

/**
 * Saves a character from a scene to the person's Mage account. The design sheet becomes the
 * character's portrait, which Mage keeps for good, unlike results, which expire after 30 days.
 * Costs no gems.
 */
export const POST = signedIn(async ({ user }, request) => {
  const parsed = z
    .object({
      name: z.string().trim().min(1).max(40),
      look: z.string().max(800),
      voice: z.string().max(160).optional(),
      image: z
        .string()
        .max(600)
        .regex(/^https:\/\/([\w-]+\.)*mage\.space\//),
    })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_request", "That character could not be saved.");
  if (isMock) return fail(409, "mock", "Characters cannot be saved in mock mode.");
  const { name, look, voice, image } = parsed.data;
  const saved = await createCharacter({ name, image, description: look.slice(0, 500) || undefined });
  // The full look and voice live beside the character where the deployment keeps a library.
  if (libraryAvailable()) await put(user, "characters", saved.id, { id: saved.id, look, voice } satisfies CharacterNotes);
  return {
    character: {
      id: saved.id,
      handle: saved.handle,
      name: saved.name,
      look,
      voice,
      url: saved.image_url,
      hasVoiceClip: !!saved.voice_url,
    } satisfies AccountCharacter,
  };
});
