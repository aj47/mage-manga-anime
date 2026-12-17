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

export async function animate(projectId: string) {
  const project = getProject(projectId);
  const version = project && currentVersion(project);
  if (!project?.script || !version?.url) return;
  patchProject(projectId, (p) => ({
    ...p,
    films: { ...p.films, [version.id]: { requestId: "", status: "pending", seconds: 0, createdAt: Date.now() } },
  }));
  try {
    const { requestId, seconds } = await post<{ requestId: string; seconds: number }>("/api/video", {
      script: project.script,
      style: project.style,
      pageUrl: version.url,
    });
    patchFilm(projectId, version.id, { requestId, seconds });
    await trackFilm(projectId, version.id, requestId);
  } catch (error) {
    patchFilm(projectId, version.id, { status: "failed", error: message(error) });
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
    else if (Date.now() - film.createdAt > 150_000)
      patchFilm(projectId, versionId, { status: "failed", error: "That film was interrupted." });
  }
}
