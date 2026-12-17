"use client";

import type { FilmOptions } from "../film";
import type { Project, Script, Sheet } from "../types";
import { ApiError, post, waitForJob } from "./api";
import { addProject, currentVersion, getProject, patchFilm, patchProject, patchVersion } from "./store";

const uid = () => crypto.randomUUID().slice(0, 8);
const message = (error: unknown) => (error instanceof ApiError ? error.message : "Something went wrong. Try again.");

/** Request ids already being polled, so a reload or re-render never polls one twice. */
const tracking = new Set<string>();

/** With `review`, the flow stops at the storyboard so it can be edited before any art is drawn. */
export async function startProject(idea: string, style: string, review = false) {
  const id = uid();
  addProject({ id, idea, style, review, versions: [], films: {}, createdAt: Date.now() });
  await writeScript(id);
}

/** The characters that have a finished design sheet, as the references sent with a draw. */
function designed(project: Project) {
  return (project.script?.characters ?? []).flatMap((character, index) => {
    const url = project.sheets?.[index]?.url;
    return url ? [{ name: character.name, url }] : [];
  });
}

/** Fingerprint of what a page is drawn from, to tell when the storyboard has moved on. */
export function drawKey(project: Project) {
  const text = JSON.stringify([project.script, designed(project)]);
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  return String(hash);
}

/** Applies an edit to the script, and optionally to the rest of the project in the same write. */
export function editScript(projectId: string, change: (script: Script) => Script, also?: (project: Project) => Project) {
  patchProject(projectId, (p) => {
    if (!p.script) return p;
    const next = { ...p, script: change(p.script) };
    return also ? also(next) : next;
  });
}

function setSheet(projectId: string, index: number, sheet: Sheet | null) {
  patchProject(projectId, (p) => {
    const sheets = Array.from({ length: p.script?.characters.length ?? 0 }, (_, i) => p.sheets?.[i] ?? null);
    sheets[index] = sheet;
    return { ...p, sheets };
  });
}

/**
 * Draws a character's design sheet, from their written look or from an uploaded picture.
 * With a picture, the server also rewrites the look to match it.
 */
export async function designCharacter(projectId: string, index: number, image?: string) {
  const character = getProject(projectId)?.script?.characters[index];
  if (!character) return;
  setSheet(projectId, index, { requestId: "", status: "pending" });
  try {
    const { requestId, look } = await post<{ requestId: string; look: string }>("/api/cast", {
      name: character.name.trim() || "Character",
      look: character.look,
      image,
    });
    if (image) {
      editScript(projectId, (s) => ({ ...s, characters: s.characters.map((c, i) => (i === index ? { ...c, look } : c)) }));
    }
    setSheet(projectId, index, { requestId, status: "pending" });
    await trackSheet(projectId, index, requestId);
  } catch (error) {
    setSheet(projectId, index, { requestId: "", status: "failed", error: message(error) });
  }
}

async function trackSheet(projectId: string, index: number, requestId: string) {
  if (tracking.has(requestId)) return;
  tracking.add(requestId);
  try {
    const job = await waitForJob(requestId, "image");
    // The cast may have been reordered while this was drawn; find the sheet by its request.
    const at = getProject(projectId)?.sheets?.findIndex((sheet) => sheet?.requestId === requestId) ?? -1;
    if (at < 0) return;
    setSheet(
      projectId,
      at,
      job.status === "completed" && job.url
        ? { requestId, status: "ready", url: job.url }
        : { requestId, status: "failed", error: job.error?.message ?? "The design could not be drawn. Try again." },
    );
  } catch (error) {
    setSheet(projectId, index, { requestId, status: "failed", error: message(error) });
  } finally {
    tracking.delete(requestId);
  }
}

/** Ends the storyboard review and draws the first page. */
export async function approveStoryboard(projectId: string) {
  patchProject(projectId, (p) => ({ ...p, review: false }));
  await drawPage(projectId, "First draft");
}

export async function writeScript(projectId: string) {
  const project = getProject(projectId);
  const key = `script:${projectId}`;
  if (!project || tracking.has(key)) return;
  tracking.add(key);
  patchProject(projectId, (p) => ({ ...p, error: undefined }));
  try {
    const { script } = await post<{ script: Script }>("/api/script", { idea: project.idea, style: project.style });
    patchProject(projectId, (p) => ({ ...p, script }));
    if (!getProject(projectId)?.review) await drawPage(projectId, "First draft");
  } catch (error) {
    patchProject(projectId, (p) => ({ ...p, error: message(error) }));
  } finally {
    tracking.delete(key);
  }
}

/** Draws a new version of the page: fresh from the script, or an edit of the current one. */
export async function drawPage(projectId: string, note: string, instruction?: string) {
  const project = getProject(projectId);
  if (!project?.script) return;
  const base = currentVersion(project);
  const versionId = uid();
  patchProject(projectId, (p) => ({
    ...p,
    error: undefined,
    versions: [
      ...p.versions,
      { id: versionId, requestId: "", note, status: "pending", drawnFrom: drawKey(project), createdAt: Date.now() },
    ],
    currentVersionId: versionId,
  }));
  try {
    const { requestId } = await post<{ requestId: string }>("/api/page", {
      script: project.script,
      style: project.style,
      sheets: designed(project),
      edit: instruction && base?.url ? { imageUrl: base.url, instruction } : undefined,
    });
    patchVersion(projectId, versionId, { requestId });
    await trackVersion(projectId, versionId, requestId);
  } catch (error) {
    dropVersion(projectId, versionId, message(error));
  }
}

async function trackVersion(projectId: string, versionId: string, requestId: string) {
  if (tracking.has(requestId)) return;
  tracking.add(requestId);
  try {
    const job = await waitForJob(requestId, "image");
    if (job.status === "completed" && job.url) patchVersion(projectId, versionId, { status: "ready", url: job.url });
    else dropVersion(projectId, versionId, job.error?.message ?? "The page could not be drawn. Try again.");
  } catch (error) {
    dropVersion(projectId, versionId, message(error));
  } finally {
    tracking.delete(requestId);
  }
}

/** A failed draw is removed and the previous page comes back, with the reason shown. */
function dropVersion(projectId: string, versionId: string, reason: string) {
  patchProject(projectId, (p) => {
    const versions = p.versions.filter((v) => v.id !== versionId);
    const fallback = [...versions].reverse().find((v) => v.status === "ready");
    return {
      ...p,
      versions,
      currentVersionId: p.currentVersionId === versionId ? fallback?.id : p.currentVersionId,
      error: reason,
    };
  });
}

/**
 * Starts a film for the current page. Keyframes already painted for this page in the same
 * format are reused, so changing the model or the language does not pay for them again.
 */
export async function animate(projectId: string, options: FilmOptions) {
  const project = getProject(projectId);
  const version = project && currentVersion(project);
  if (!project?.script || !version?.url) return;
  const previous = project.films[version.id];
  const keyframes = previous?.options.format === options.format ? previous.keyframes.filter((k) => k.url) : [];
  const complete = keyframes.length === project.script.panels.length;
  patchProject(projectId, (p) => ({
    ...p,
    filmOptions: options,
    films: {
      ...p.films,
      [version.id]: {
        options,
        keyframes: complete ? keyframes : [],
        requestId: "",
        status: "pending",
        seconds: 0,
        createdAt: Date.now(),
      },
    },
  }));
  await produceFilm(projectId, version.id);
}

/**
 * Runs a film from wherever it stands: keyframes, then shot list and animation.
 * Each step records its request ids first, so a reload continues instead of paying twice.
 */
async function produceFilm(projectId: string, versionId: string) {
  const key = `film:${projectId}:${versionId}`;
  if (tracking.has(key)) return;
  tracking.add(key);
  try {
    const project = getProject(projectId);
    const version = project?.versions.find((v) => v.id === versionId);
    let film = project?.films[versionId];
    if (!project?.script || !version?.url || !film) return;
    const input = { script: project.script, style: project.style, pageUrl: version.url };
    const sheets = designed(project);

    if (!film.keyframes.length) {
      const { requestIds } = await post<{ requestIds: string[] }>("/api/keyframes", {
        ...input,
        sheets,
        format: film.options.format,
      });
      patchFilm(projectId, versionId, { keyframes: requestIds.map((requestId) => ({ requestId })) });
      film = getProject(projectId)?.films[versionId];
      if (!film) return;
    }

    // The frames are painted in parallel and each appears in the filmstrip as it lands.
    await Promise.all(
      film.keyframes.map(async (frame, index) => {
        if (frame.url) return;
        const job = await waitForJob(frame.requestId, "image");
        if (job.status !== "completed" || !job.url) {
          throw new ApiError("keyframe", job.error?.message ?? "A keyframe could not be painted. Try again.");
        }
        patchProject(projectId, (p) => {
          const current = p.films[versionId];
          if (!current) return p;
          const keyframes = current.keyframes.map((k, i) => (i === index ? { ...k, url: job.url } : k));
          return { ...p, films: { ...p.films, [versionId]: { ...current, keyframes } } };
        });
      }),
    );

    film = getProject(projectId)?.films[versionId];
    if (!film || film.requestId || film.status !== "pending") return;
    const { requestId, seconds } = await post<{ requestId: string; seconds: number }>("/api/video", {
      ...input,
      keyframes: film.keyframes.map((k) => k.url),
      options: film.options,
    });
    patchFilm(projectId, versionId, { requestId, seconds });
    await trackFilm(projectId, versionId, requestId);
  } catch (error) {
    // Painted frames are kept, so trying again only redoes what failed.
    patchProject(projectId, (p) => {
      const current = p.films[versionId];
      if (!current) return p;
      const keyframes = current.keyframes.every((k) => k.url) ? current.keyframes : [];
      return { ...p, films: { ...p.films, [versionId]: { ...current, keyframes, status: "failed", error: message(error) } } };
    });
  } finally {
    tracking.delete(key);
  }
}

async function trackFilm(projectId: string, versionId: string, requestId: string) {
  if (tracking.has(requestId)) return;
  tracking.add(requestId);
  try {
    const job = await waitForJob(requestId, "video");
    patchFilm(
      projectId,
      versionId,
      job.status === "completed" && job.url
        ? { status: "ready", url: job.url }
        : { status: "failed", error: job.error?.message ?? "The film could not be made. Try again." },
    );
  } catch (error) {
    patchFilm(projectId, versionId, { status: "failed", error: message(error) });
  } finally {
    tracking.delete(requestId);
  }
}

/**
 * Called once when a project is shown. Anything still pending after a reload is picked
 * back up by its request id; anything that never reached Mage is cleared.
 */
export function resume(projectId: string) {
  const project = getProject(projectId);
  if (!project) return;
  if (!project.script) {
    if (!project.error) void writeScript(projectId);
    return;
  }
  (project.sheets ?? []).forEach((sheet, index) => {
    if (sheet?.status !== "pending") return;
    if (sheet.requestId) void trackSheet(projectId, index, sheet.requestId);
    else setSheet(projectId, index, null);
  });
  for (const version of project.versions) {
    if (version.status !== "pending") continue;
    if (version.requestId) void trackVersion(projectId, version.id, version.requestId);
    else if (Date.now() - version.createdAt > 30_000) dropVersion(projectId, version.id, "That draw was interrupted.");
  }
  for (const [versionId, film] of Object.entries(project.films)) {
    if (film.status !== "pending") continue;
    if (film.requestId) void trackFilm(projectId, versionId, film.requestId);
    // Still painting keyframes: the video has not been submitted, so carry on.
    else if (film.keyframes.length && film.keyframes.some((k) => !k.url)) void produceFilm(projectId, versionId);
    // Otherwise the video submit may or may not have landed, so it is not repeated.
    else if (!tracking.has(`film:${projectId}:${versionId}`) && Date.now() - film.createdAt > 150_000)
      patchFilm(projectId, versionId, { status: "failed", error: "That film was interrupted." });
  }
}
