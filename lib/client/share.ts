"use client";

import { GALLERY, galleryMedia } from "../gallery";
import type { Project } from "../types";
import { currentVersion } from "./store";

/** What a share link shows: the page, and the film if there is one. */
export interface Shared {
  title: string;
  logline: string;
  idea: string;
  style: string;
  pageUrl: string;
  filmUrl?: string;
  posterUrl?: string;
}

/**
 * A share link carries its own data: the project is compressed into the URL fragment,
 * `/s#d=...`. There is no database to write to, nothing for a server to store or leak,
 * and the fragment never leaves the browser. The price is a long link, and the media
 * it points to lives on Mage's CDN for 30 days.
 */
export async function shareLink(project: Project) {
  const version = currentVersion(project);
  if (!project.script || !version?.url) return null;
  const film = project.films[version.id];
  const shared: Shared = {
    title: project.script.title,
    logline: project.script.logline,
    idea: project.idea,
    style: project.style,
    pageUrl: version.url,
    filmUrl: film?.status === "ready" ? film.takes[film.chosen]?.url : undefined,
    posterUrl: film?.keyframes[0]?.url,
  };
  return `${location.origin}/s#d=${await pack(JSON.stringify(shared))}`;
}

/** Reads `#d=<data>` (a shared project) or `#g=<slug>` (a gallery example). */
export async function readShare(hash: string): Promise<Shared | null> {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const example = GALLERY.find((g) => g.slug === params.get("g"));
  if (example) return { ...example, ...galleryMedia(example.slug) };
  const data = params.get("d");
  if (!data) return null;
  try {
    const shared = JSON.parse(await unpack(data)) as Shared;
    // Only Mage-hosted media is shown, so a crafted link cannot embed anything else.
    const safe = (url?: string) => !url || /^https:\/\/[\w.-]*mage\.space\//.test(url);
    return safe(shared.pageUrl) && safe(shared.filmUrl) && safe(shared.posterUrl) ? shared : null;
  } catch {
    return null;
  }
}

async function pump(text: Uint8Array, transform: CompressionStream | DecompressionStream) {
  const stream = new Blob([text as BlobPart]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function pack(text: string) {
  const bytes = await pump(new TextEncoder().encode(text), new CompressionStream("deflate-raw"));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function unpack(data: string) {
  const binary = atob(data.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(await pump(bytes, new DecompressionStream("deflate-raw")));
}
