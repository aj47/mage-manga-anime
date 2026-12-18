"use client";

import { shotTimes, type FilmOptions, type Plan } from "../film";
import type { Film, Project, Script, Sheet, Take } from "../types";
import { ApiError, post, waitForJob } from "./api";
import { filmStrips } from "./frames";
import { addProject, currentVersion, getProject, patchProject, patchVersion } from "./store";

const uid = () => crypto.randomUUID().slice(0, 8);
const message = (error: unknown) => (error instanceof ApiError ? error.message : "Something went wrong. Try again.");

/** Request ids already being polled, so a reload or re-render never polls one twice. */
const tracking = new Set<string>();

/** A character added on the first screen: a name and a picture, already shrunk to a data URL. */
export interface CastSeed {
  name: string;
  image: string;
}

/**
 * Starts a project. With `review`, the flow stops at the storyboard so it can be edited
 * before any art is drawn. With `cast`, each uploaded character gets a look written from
 * its picture and a design sheet, and the story is written around them.
 */
export async function startProject(idea: string, style: string, review = false, cast: CastSeed[] = []) {
  const id = uid();
  // Held while the cast is prepared, so `resume` does not start the script without it.
  tracking.add(`start:${id}`);
  addProject({ id, idea, style, review, versions: [], films: {}, createdAt: Date.now() });
  if (cast.length) {
    try {
      const given = await Promise.all(
        cast.map(async (member, index) => {
          const name = member.name.trim() || `Character ${index + 1}`;
          const { requestId, look } = await post<{ requestId: string; look: string }>("/api/cast", { name, look: "", image: member.image });
          return { name, look, requestId };
        }),
      );
      patchProject(id, (p) => ({ ...p, given }));
    } catch (error) {
      tracking.delete(`start:${id}`);
      return patchProject(id, (p) => ({ ...p, error: message(error) }));
    }
  }
  tracking.delete(`start:${id}`);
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
    const given = project.given ?? [];
    const { script } = await post<{ script: Script }>("/api/script", {
      idea: project.idea,
      style: project.style,
      cast: given.map(({ name, look }) => ({ name, look })),
    });
    // The user's characters lead the cast, so their sheets line up with the first entries.
    patchProject(projectId, (p) => ({
      ...p,
      script,
      sheets: script.characters.map((_, i) => (given[i] ? { requestId: given[i].requestId, status: "pending" as const } : null)),
    }));
    const sheets = Promise.all(given.map((member, index) => trackSheet(projectId, index, member.requestId)));
    if (getProject(projectId)?.review) return;
    // The page waits for the design sheets, since it is drawn from them.
    await sheets;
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
 * format are reused, and so is the shot plan when the language is unchanged, so a retake
 * or a change of model does not pay for them again or lose the user's edits.
 * With `review`, the film stops for approval once the keyframes and plan exist.
 */
export async function animate(projectId: string, options: FilmOptions, review = false) {
  const project = getProject(projectId);
  const version = project && currentVersion(project);
  if (!project?.script || !version?.url) return;
  const previous = project.films[version.id];
  const painted = previous?.options.format === options.format ? previous.keyframes.filter((k) => k.url) : [];
  const keyframes = painted.length === project.script.panels.length ? painted : [];
  const plan = keyframes.length && previous?.options.language === options.language ? previous.plan : undefined;
  patchProject(projectId, (p) => ({
    ...p,
    filmOptions: options,
    films: {
      ...p.films,
      [version.id]: { options, review, keyframes, plan, seconds: 0, takes: [], chosen: 0, status: "pending", createdAt: Date.now() },
    },
  }));
  await produceFilm(projectId, version.id);
}

/** Replaces the film's fields. */
function setFilm(projectId: string, versionId: string, change: (film: Film) => Film) {
  patchProject(projectId, (p) => (p.films[versionId] ? { ...p, films: { ...p.films, [versionId]: change(p.films[versionId]) } } : p));
}

const filmOf = (projectId: string, versionId: string) => getProject(projectId)?.films[versionId];

/**
 * Runs a film from wherever it stands: keyframes, shot plan, an optional pause for review,
 * then the takes. Each step records its request ids first, so a reload continues instead
 * of paying twice.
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

    if (!film.keyframes.length) {
      const { requestIds } = await post<{ requestIds: string[] }>("/api/keyframes", {
        ...input,
        sheets: designed(project),
        format: film.options.format,
      });
      setFilm(projectId, versionId, (f) => ({ ...f, keyframes: requestIds.map((requestId) => ({ requestId })) }));
    }
    await paintKeyframes(projectId, versionId);

    film = filmOf(projectId, versionId);
    if (!film || film.status !== "pending" || film.takes.length) return;
    if (!film.plan) {
      const { plan } = await post<{ plan: Plan }>("/api/plan", {
        ...input,
        keyframes: film.keyframes.map((k) => k.url),
        options: film.options,
      });
      setFilm(projectId, versionId, (f) => ({ ...f, plan }));
    }

    film = filmOf(projectId, versionId);
    if (!film?.plan || film.status !== "pending") return;
    if (film.review) return setFilm(projectId, versionId, (f) => ({ ...f, status: "review" }));
    await renderFilm(projectId, versionId);
  } catch (error) {
    // Painted frames are kept, so trying again only redoes what failed.
    setFilm(projectId, versionId, (f) => ({
      ...f,
      keyframes: f.keyframes.every((k) => k.url) ? f.keyframes : [],
      status: "failed",
      error: message(error),
    }));
  } finally {
    tracking.delete(key);
  }
}

/** Waits for every keyframe that is still being painted; each appears in the filmstrip as it lands. */
async function paintKeyframes(projectId: string, versionId: string) {
  await Promise.all(
    (filmOf(projectId, versionId)?.keyframes ?? []).map(async (frame) => {
      if (frame.url) return;
      const job = await waitForJob(frame.requestId, "image");
      if (job.status !== "completed" || !job.url) {
        throw new ApiError("keyframe", job.error?.message ?? "A keyframe could not be painted. Try again.");
      }
      setFilm(projectId, versionId, (f) => ({
        ...f,
        keyframes: f.keyframes.map((k) => (k.requestId === frame.requestId ? { ...k, url: job.url } : k)),
      }));
    }),
  );
}

/** Submits the takes for a film whose keyframes and plan are ready, and follows them. */
async function renderFilm(projectId: string, versionId: string) {
  const project = getProject(projectId);
  const film = project?.films[versionId];
  if (!project || !film?.plan) return;
  const { requestIds, seconds } = await post<{ requestIds: string[]; seconds: number }>("/api/video", {
    style: project.style,
    plan: film.plan,
    keyframes: film.keyframes.map((k) => k.url),
    options: film.options,
  });
  setFilm(projectId, versionId, (f) => ({
    ...f,
    seconds,
    status: "pending",
    takes: requestIds.map((requestId) => ({ requestId, status: "pending" })),
  }));
  await Promise.all(requestIds.map((requestId) => trackTake(projectId, versionId, requestId)));
}

/** Called from the review screen: the user has approved the shots. */
export async function approveShots(projectId: string) {
  const project = getProject(projectId);
  const version = project && currentVersion(project);
  if (!version || project?.films[version.id]?.status !== "review") return;
  setFilm(projectId, version.id, (f) => ({ ...f, review: false, status: "pending", createdAt: Date.now() }));
  try {
    await renderFilm(projectId, version.id);
  } catch (error) {
    setFilm(projectId, version.id, (f) => ({ ...f, status: "failed", error: message(error) }));
  }
}

/** Edits the shot plan while it is under review. */
export function editPlan(projectId: string, versionId: string, change: (plan: Plan) => Plan) {
  setFilm(projectId, versionId, (f) => (f.plan ? { ...f, plan: change(f.plan) } : f));
}

/** Repaints one keyframe during review, leaving the others and the plan as they are. */
export async function redoKeyframe(projectId: string, versionId: string, index: number) {
  const project = getProject(projectId);
  const version = project?.versions.find((v) => v.id === versionId);
  const film = project?.films[versionId];
  if (!project?.script || !version?.url || !film) return;
  const old = film.keyframes[index];
  try {
    const { requestIds } = await post<{ requestIds: string[] }>("/api/keyframes", {
      script: project.script,
      style: project.style,
      pageUrl: version.url,
      sheets: designed(project),
      format: film.options.format,
      panels: [index],
    });
    setFilm(projectId, versionId, (f) => ({
      ...f,
      keyframes: f.keyframes.map((k, i) => (i === index ? { requestId: requestIds[0] } : k)),
    }));
    await paintKeyframes(projectId, versionId);
  } catch (error) {
    // Put the old frame back; a failed redo should not cost the user the frame they had.
    setFilm(projectId, versionId, (f) => ({ ...f, keyframes: f.keyframes.map((k, i) => (i === index ? old : k)), error: message(error) }));
  }
}

function setTake(projectId: string, versionId: string, requestId: string, change: Partial<Take>) {
  setFilm(projectId, versionId, (f) => {
    const takes = f.takes.map((t) => (t.requestId === requestId ? { ...t, ...change } : t));
    const settled = takes.every((t) => t.status !== "pending");
    const anyReady = takes.some((t) => t.status === "ready");
    // The film is ready once every take has finished and at least one succeeded.
    const status = !settled ? f.status : anyReady ? "ready" : "failed";
    // Show the first take that is ready; once the film is ready the user's pick is kept.
    const chosen = f.status === "ready" && takes[f.chosen]?.status === "ready" ? f.chosen : Math.max(0, takes.findIndex((t) => t.status === "ready"));
    return { ...f, takes, status, chosen, error: status === "failed" ? takes.find((t) => t.error)?.error : f.error };
  });
}

async function trackTake(projectId: string, versionId: string, requestId: string) {
  if (tracking.has(requestId)) return;
  tracking.add(requestId);
  try {
    const job = await waitForJob(requestId, "video");
    if (job.status === "completed" && job.url) {
      setTake(projectId, versionId, requestId, { status: "ready", url: job.url });
      void checkTake(projectId, versionId, requestId);
    } else {
      setTake(projectId, versionId, requestId, { status: "failed", error: job.error?.message ?? "The film could not be made. Try again." });
    }
  } catch (error) {
    setTake(projectId, versionId, requestId, { status: "failed", error: message(error) });
  } finally {
    tracking.delete(requestId);
  }
}

/**
 * Checks a finished take for dropped lines and visible mistakes. The check is advice:
 * if it cannot run, the take is simply shown without one.
 */
async function checkTake(projectId: string, versionId: string, requestId: string) {
  const film = filmOf(projectId, versionId);
  const take = film?.takes.find((t) => t.requestId === requestId);
  if (!film?.plan || !take?.url || take.check) return;
  setTake(projectId, versionId, requestId, { check: { status: "checking", missing: [], issues: [] } });
  try {
    const strips = await filmStrips(take.url, shotTimes(film.plan, film.seconds));
    const found = await post<{ missing: string[]; issues: { shot: number; problem: string }[] }>("/api/check", {
      filmUrl: take.url,
      plan: film.plan,
      listen: film.options.language === "en",
      strips,
    });
    setTake(projectId, versionId, requestId, { check: { status: "done", ...found } });
  } catch {
    setTake(projectId, versionId, requestId, { check: { status: "done", missing: [], issues: [] } });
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
    if (!project.error && !tracking.has(`start:${projectId}`)) void writeScript(projectId);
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
    const pending = film.takes.filter((take) => take.status === "pending");
    if (pending.length) pending.forEach((take) => void trackTake(projectId, versionId, take.requestId));
    // Before the plan exists nothing expensive has been submitted, so carry on from there.
    else if (!film.takes.length && (!film.plan || film.review)) void produceFilm(projectId, versionId);
    // With a plan and no takes, the render may or may not have been submitted, so it is not repeated.
    else if (!tracking.has(`film:${projectId}:${versionId}`) && Date.now() - film.createdAt > 150_000)
      setFilm(projectId, versionId, (f) => ({ ...f, status: "failed", error: "That film was interrupted." }));
  }
}
