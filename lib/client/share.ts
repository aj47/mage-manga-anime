"use client";

import { z } from "zod";
import { panelStarts } from "../film";
import { subtitleCues, type Cue } from "../subtitles";
import type { PanelBox } from "./panels";
import { GALLERY, galleryMedia } from "../gallery";
import type { Project } from "../types";
import { currentVersion } from "./store";

/** What a share link shows: the page, and the film if there is one. */
export interface Shared {
  /** Set on gallery examples, which can also be opened as a full project. */
  slug?: string;
  title: string;
  logline: string;
  idea: string;
  style: string;
  pageUrl: string;
  filmUrl?: string;
  posterUrl?: string;
  boxes?: PanelBox[];
  starts?: number[];
  /** The film's spoken lines and when each is on screen. */
  cues?: Cue[];
  focus?: number;
  vertical?: boolean;
  approximate?: boolean;
  expires?: number;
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
  if (project.example) return location.origin + "/s#g=" + project.example;
  if (version.requestId.startsWith("mock_")) return location.origin + "/s#g=storm";
  const draft = project.films[version.id];
  const film = draft?.takes[draft.chosen]?.url ? draft : draft?.history?.[0];
  const take = film?.takes[film.chosen];
  const script = version.snapshot ?? project.script;
  const starts = film && take?.url ? (take.starts ?? panelStarts(film.plan, film.seconds, film.keyframes.length)) : undefined;
  // A film voiced in another language is subtitled with the page's own wording.
  const cues = film ? subtitleCues(film.plan, starts, film.seconds, film.options.language === "en" ? undefined : script) : [];
  const shared: Shared = {
    title: script.title,
    logline: script.logline,
    // A link carries its data in the URL, so a long telling is cut to its opening.
    idea: project.idea.slice(0, 600),
    style: project.style,
    pageUrl: version.url,
    filmUrl: take?.url,
    expires: version.createdAt + 30 * 86400000,
    starts,
    cues: cues.length ? cues : undefined,
    vertical: film?.options.format === "9:16",
    approximate: !take?.starts || take.approximate,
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
    if (data.length > 16000) return null;
    const url = z
      .string()
      .max(1600)
      .url()
      .refine((value) => {
        const u = new URL(value);
        return u.protocol === "https:" && /(^|\.)mage\.space$/i.test(u.hostname);
      });
    const result = z
      .object({
        title: z.string().max(100),
        logline: z.string().max(500),
        idea: z.string().max(600),
        style: z.enum(["colour", "shonen", "seinen", "shojo", "custom"]),
        pageUrl: url,
        filmUrl: url.optional(),
        posterUrl: url.optional(),
        expires: z.number().optional(),
        vertical: z.boolean().optional(),
        approximate: z.boolean().optional(),
        starts: z
          .array(z.number().min(0).max(30))
          .min(1)
          .max(8)
          .refine((v) => v[0] === 0 && v.every((t, i) => !i || t > v[i - 1]))
          .optional(),
        cues: z
          .array(z.object({ from: z.number().min(0).max(31), to: z.number().min(0).max(31), text: z.string().max(300) }))
          .max(8)
          .optional(),
      })
      .parse(JSON.parse(await unpack(data)));
    return result.expires && result.expires < Date.now() ? null : result;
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
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function unpack(data: string) {
  const binary = atob(data.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(await pump(bytes, new DecompressionStream("deflate-raw")));
}
