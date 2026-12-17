"use client";

import type { Script } from "../types";
import { ApiError, post, waitForJob } from "./api";
import { addProject, currentVersion, getProject, patchFilm, patchProject, patchVersion } from "./store";

const uid = () => crypto.randomUUID().slice(0, 8);
const message = (error: unknown) => (error instanceof ApiError ? error.message : "Something went wrong. Try again.");

/** Request ids already being polled, so a reload or re-render never polls one twice. */
const tracking = new Set<string>();

export async function startProject(idea: string, style: string) {
  const id = uid();
  addProject({ id, idea, style, versions: [], films: {}, createdAt: Date.now() });
  await writeScript(id);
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
    await drawPage(projectId, "First draft");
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
    versions: [...p.versions, { id: versionId, requestId: "", note, status: "pending", createdAt: Date.now() }],
    currentVersionId: versionId,
  }));
  try {
    const { requestId } = await post<{ requestId: string }>("/api/page", {
      script: project.script,
      style: project.style,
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

/** Starts a film for the current page, reusing its colour key if one was already made. */
export async function animate(projectId: string) {
  const project = getProject(projectId);
  const version = project && currentVersion(project);
  if (!project?.script || !version?.url) return;
  const colourUrl = project.films[version.id]?.colourUrl;
  patchProject(projectId, (p) => ({
    ...p,
    films: { ...p.films, [version.id]: { colourUrl, requestId: "", status: "pending", seconds: 0, createdAt: Date.now() } },
  }));
  await produceFilm(projectId, version.id);
}

/**
 * Runs a film from wherever it stands: colour key, then shot list and animation.
 * Each step records its request id first, so a reload continues instead of paying twice.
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
    const input = { script: project.script, style: project.style };

    let reference = film.colourUrl ?? version.url;
    // A page drawn in colour is its own colour key.
    if (!film.colourUrl && project.style !== "colour") {
      let colourRequestId = film.colourRequestId;
      if (!colourRequestId) {
        colourRequestId = (await post<{ requestId: string }>("/api/colour", { ...input, pageUrl: version.url })).requestId;
        patchFilm(projectId, versionId, { colourRequestId });
      }
      const job = await waitForJob(colourRequestId, "image");
      if (job.status !== "completed" || !job.url) throw new ApiError("colour", job.error?.message ?? "The page could not be coloured.");
      reference = job.url;
      patchFilm(projectId, versionId, { colourUrl: reference });
    }

    film = getProject(projectId)?.films[versionId];
    if (!film || film.requestId) return;
    const { requestId, seconds } = await post<{ requestId: string; seconds: number }>("/api/video", {
      ...input,
      pageUrl: version.url,
      referenceUrl: reference,
    });
    patchFilm(projectId, versionId, { requestId, seconds });
    await trackFilm(projectId, versionId, requestId);
  } catch (error) {
    patchFilm(projectId, versionId, { status: "failed", error: message(error) });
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
  for (const version of project.versions) {
    if (version.status !== "pending") continue;
    if (version.requestId) void trackVersion(projectId, version.id, version.requestId);
    else if (Date.now() - version.createdAt > 30_000) dropVersion(projectId, version.id, "That draw was interrupted.");
  }
  for (const [versionId, film] of Object.entries(project.films)) {
    if (film.status !== "pending") continue;
    if (film.requestId) void trackFilm(projectId, versionId, film.requestId);
    // Still on the colour key: nothing expensive has been submitted, so carry on.
    else if (film.colourRequestId && !film.colourUrl) void produceFilm(projectId, versionId);
    // Past the colour key with no video id: the submit may or may not have landed, so do not repeat it.
    else if (!tracking.has(`film:${projectId}:${versionId}`) && Date.now() - film.createdAt > 150_000)
      patchFilm(projectId, versionId, { status: "failed", error: "That film was interrupted." });
  }
}
