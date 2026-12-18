import { z } from "zod";
import { fail, signedIn } from "@/lib/http";
import { get, put } from "@/lib/library";

const Id = z.string().regex(/^[\w-]{1,40}$/);
/** The browser's project as it is. Only the fields the merge depends on are checked. */
const Saved = z.looseObject({ id: Id, updatedAt: z.number().int().positive(), example: z.never().optional() });
// Upstash's free tier refuses requests over 1 MB; a project with a style picture is well under.
const LIMIT = 900_000;

const idOf = (request: Request) => decodeURIComponent(new URL(request.url).pathname.split("/").pop() ?? "");

/** Saves one scene. An older copy never replaces a newer one, so two devices cannot undo each other. */
export const PUT = signedIn(async ({ user }, request) => {
  const id = idOf(request);
  const text = await request.text();
  if (text.length > LIMIT) return fail(413, "too_large", "This scene is too large to save to your account.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail(400, "invalid_request", "That scene was not understood.");
  }
  const parsed = Saved.safeParse(body);
  if (!parsed.success || parsed.data.id !== id || !Id.safeParse(id).success)
    return fail(400, "invalid_request", "That scene was not understood.");
  const current = await get<{ updatedAt?: number }>(user, "projects", id);
  if (current?.updatedAt && current.updatedAt > parsed.data.updatedAt) return { saved: false, newer: current };
  await put(user, "projects", id, parsed.data);
  return { saved: true };
});

/**
 * Removes a scene. A dated marker is left in its place, so another device that still has the
 * scene drops it on its next sync instead of sending it back, unless it was changed there later.
 */
export const DELETE = signedIn(async ({ user }, request) => {
  const id = idOf(request);
  if (!Id.safeParse(id).success) return fail(400, "invalid_request", "Unknown scene.");
  await put(user, "projects", id, { id, deleted: true, updatedAt: Date.now() });
  return { removed: true };
});
