import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * A connected Mage account. Koma has no accounts of its own: a person signs in by pasting
 * their Mage API key, generations draw from their gems, and the characters they save live
 * in their Mage account. The key is kept only in this sealed cookie, never in a database.
 */
export interface Session {
  /** The person's Mage API key. */
  key: string;
  /** Stable id for their Koma library, derived from the key. The same key on any device opens the same library. */
  user: string;
}

const COOKIE = "koma_mage";
const MAX_AGE = 60 * 60 * 24 * 30;

/** A hash of the key, so the library is keyed to the account without storing the key. */
export const userIdOf = (key: string) => createHash("sha256").update("koma-user:" + key).digest("hex").slice(0, 24);

let cached: Buffer | null | undefined;
/**
 * AES key for the cookie. Deployments set SESSION_SECRET; local development keeps a random
 * secret in a file beside the budget ledger. Without either, connecting is unavailable.
 */
function secret(): Buffer | null {
  if (cached !== undefined) return cached;
  const configured = process.env.SESSION_SECRET;
  if (configured) return (cached = createHash("sha256").update(configured).digest());
  if (process.env.VERCEL) return (cached = null);
  const file = join(process.cwd(), ".koma-session-secret");
  if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600 });
  return (cached = createHash("sha256").update(readFileSync(file, "utf8")).digest());
}

export const canConnect = () => secret() !== null;

function seal(session: Session) {
  const key = secret();
  if (!key) throw new Error("SESSION_SECRET is not set.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify({ k: session.key }), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

function unseal(value: string): Session | null {
  const key = secret();
  if (!key) return null;
  try {
    const raw = Buffer.from(value, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const { k } = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8"));
    return typeof k === "string" && k ? { key: k, user: userIdOf(k) } : null;
  } catch {
    return null;
  }
}

/** The connected account on this request, if any. */
export function sessionOf(request: Request): Session | null {
  const header = request.headers.get("cookie") ?? "";
  const match = header.split(/;\s*/).find((part) => part.startsWith(COOKIE + "="));
  return match ? unseal(decodeURIComponent(match.slice(COOKIE.length + 1))) : null;
}

const flags = () => `Path=/; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
export const sessionCookie = (key: string) => `${COOKIE}=${seal({ key, user: userIdOf(key) })}; Max-Age=${MAX_AGE}; ${flags()}`;
export const clearedCookie = () => `${COOKIE}=; Max-Age=0; ${flags()}`;
