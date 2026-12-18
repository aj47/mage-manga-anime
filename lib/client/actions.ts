"use client";

import { draftOptions, filmSeconds, panelStarts, type FilmOptions, type Plan } from "../film";
import { exampleProject } from "../examples";
import { recap, seriesPages, type SavedCharacter } from "../series";
import type { StyleInput } from "../styles";
import type { Film, Project, Script, Sheet, Take, PageVersion, Keyframe, FilmCheck } from "../types";
import { ApiError, post, waitForJob } from "./api";
import { saveCharacter } from "./account";
import { analyzeFilm } from "./frames";
import { addProject, currentVersion, getProject, getProjects, openProject, patchProject, patchVersion } from "./store";

const uid = () => crypto.randomUUID().slice(0, 8);
const message = (error: unknown) => (error instanceof ApiError ? error.message : "Something went wrong. Try again.");

/** Request ids already being polled, so a reload or re-render never polls one twice. */
const tracking = new Set<string>();

/** A saved example can be explored but never sends a paid job: its media is not on Mage. */
const locked = (id: string) => !!getProject(id)?.example;

/** Opens a gallery example as a project, with its storyboard, keyframes, shot plan, film and check. */
export function openExample(slug: string) {
  const project = exampleProject(slug);
  if (!project) return false;
  if (getProject(project.id)) openProject(project.id);
  else addProject(project);
  return true;
}

/** Starts a scene of the user's own from an example's storyboard. Nothing is drawn until they ask. */
export function remixExample(id: string) {
  const example = getProject(id);
  if (!example?.script) return;
  const mine = uid();
  addProject({
    id: mine,
    idea: example.idea,
    style: example.style,
    customStyle: example.customStyle,
    script: example.script,
    sheets: example.script.characters.map(() => null),
    review: true,
    versions: [],
    films: {},
    createdAt: Date.now(),
  });
  return mine;
}

/** What a request sends as the style: a preset's id, or the directions of the user's own. */
export function styleOf(project: Project): StyleInput {
  const own = project.style === "custom" ? project.customStyle : undefined;
  return own ? { page: own.page, anime: own.anime } : project.style;
}

/**
 * A character added on the first screen: a name and a picture (already shrunk to a data
 * URL), or one saved from an earlier scene, which comes with its look, voice and sheet.
 */
export type CastSeed = { name: string; image: string } | SavedCharacter;

/**
 * Starts a project. With `review`, the flow stops at the storyboard so it can be edited
 * before any art is drawn. With `cast`, the story is written around those characters: an
 * uploaded one first gets a look written from its picture and a design sheet, a saved one
 * is used as it is.
 */
export async function startProject(
  idea: string,
  style: string,
  review = false,
  cast: CastSeed[] = [],
  customStyle?: Project["customStyle"],
) {
  const id = uid();
  // Held while the cast is prepared, so `resume` does not start the script without it.
  tracking.add(`start:${id}`);
  const uploads = cast.flatMap((member) => ("image" in member ? [member] : []));
  const castRequests = uploads.map((member, index) => ({
    name: member.name.trim() || `Character ${index + 1}`,
    operation: crypto.randomUUID(),
  }));
  addProject({
    id,
    idea,
    style,
    customStyle: style === "custom" ? customStyle : undefined,
    review,
    castRequests,
    given: cast.flatMap((member) => ("image" in member ? [] : [member])),
    preparingCast: !!uploads.length,
    versions: [],
    films: {},
    createdAt: Date.now(),
  });
  if (uploads.length) {
    try {
      const results = await Promise.allSettled(
        uploads.map(async (member, index) => {
          const { name, operation } = castRequests[index];
          const { requestId, look } = await post<{ requestId: string; look: string }>("/api/cast", {
            operation,
            name,
            look: "",
            image: member.image,
          });
          patchProject(id, (p) => ({
            ...p,
            castRequests: p.castRequests?.map((c, i) => (i === index ? { ...c, requestId, look } : c)),
          }));
          return { name, look, requestId };
        }),
      );
      // The cast keeps the order it was chosen in, uploads and saved characters together.
      let next = 0;
      const given = cast.flatMap((member) => {
        if (!("image" in member)) return [member];
        const result = results[next++];
        return result.status === "fulfilled" ? [result.value] : [];
      });
      const failure = results.find((r) => r.status === "rejected");
      patchProject(id, (p) => ({ ...p, given, preparingCast: false, review: p.review || !!failure }));
      if (failure) throw failure.reason;
    } catch (error) {
      tracking.delete(`start:${id}`);
      return patchProject(id, (p) => ({ ...p, error: message(error) }));
    }
  }
  tracking.delete(`start:${id}`);
  await writeScript(id);
}

/**
 * Carries a scene's cast into a new one: every character with its look and voice, and its
 * design sheet where it has one, plus the style. As the `next` page it joins the scene's
 * series and the director is told the story so far; otherwise it is a new story with the
 * same cast. Either way it stops at the storyboard, so nothing is drawn until approved.
 */
export async function continueStory(sourceId: string, idea: string, next: boolean) {
  const source = getProject(sourceId);
  if (!source?.script || source.example) return;
  const id = uid();
  const given = source.script.characters.map((character, index) => {
    const sheet = source.sheets?.[index];
    const ready = sheet?.status === "ready" && sheet.url ? sheet : undefined;
    // A character saved to the Mage account is carried by its permanent portrait, which outlives the sheet's 30 days.
    return {
      name: character.name,
      look: character.look,
      voice: character.voice,
      requestId: ready?.requestId ?? "",
      url: ready?.mage?.url ?? ready?.url,
      mage: ready?.mage,
    };
  });
  let series: Project["series"];
  let told: string | undefined;
  if (next) {
    // The first page joins the series it starts.
    const seriesId = source.series?.id ?? uid();
    if (!source.series) patchProject(sourceId, (p) => ({ ...p, series: { id: seriesId, page: 1 } }));
    const pages = seriesPages(getProjects(), seriesId);
    series = { id: seriesId, page: Math.max(...pages.map((p) => p.series!.page)) + 1 };
    told = recap(pages.flatMap((p) => (p.script ? [p.script] : [])));
  }
  addProject({
    id,
    idea: idea.trim() || "Continue the story.",
    style: source.style,
    customStyle: source.customStyle,
    review: true,
    given,
    series,
    recap: told,
    versions: [],
    films: {},
    createdAt: Date.now(),
  });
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
  // A voice is heard, not drawn, so changing one never makes the page out of date.
  const drawn = project.script && {
    ...project.script,
    characters: project.script.characters.map((character) => ({ name: character.name, look: character.look })),
  };
  const text = JSON.stringify([drawn, designed(project)]);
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
 * Saves a character with a finished design sheet to the connected Mage account. Mage keeps
 * the sheet as the character's portrait for good, so later scenes can cast it after the
 * sheet itself has expired. The page is not redrawn: the sheet it was drawn from is unchanged.
 */
export async function saveToAccount(projectId: string, index: number) {
  const project = getProject(projectId);
  const character = project?.script?.characters[index];
  const sheet = project?.sheets?.[index];
  if (!character || sheet?.status !== "ready" || !sheet.url || sheet.mage || locked(projectId)) return;
  const saved = await saveCharacter({ name: character.name.trim() || "Character", look: character.look, voice: character.voice, image: sheet.url });
  patchProject(projectId, (p) => ({
    ...p,
    sheets: p.sheets?.map((s, i) =>
      s && i === index && s.url === sheet.url ? { ...s, mage: { id: saved.id, handle: saved.handle, url: saved.url } } : s,
    ),
  }));
}

/**
 * Draws a character's design sheet, from their written look or from an uploaded picture.
 * With a picture, the server also rewrites the look to match it.
 */
export async function designCharacter(projectId: string, index: number, image?: string) {
  const character = getProject(projectId)?.script?.characters[index];
  if (!character || locked(projectId)) return;
  const guard = "design:" + projectId + ":" + index;
  if (tracking.has(guard)) return;
  tracking.add(guard);
  setSheet(projectId, index, { requestId: "", status: "pending" });
  try {
    const { requestId, look } = await post<{ requestId: string; look: string }>("/api/cast", {
      operation: crypto.randomUUID(),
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
  } finally {
    tracking.delete(guard);
  }
}

async function poll(id: string, requestId: string, kind: "image" | "video") {
  const job = await waitForJob(requestId, kind);
  if (job.status === "completed" && !requestId.startsWith("mock_")) {
    patchProject(id, (p) => ({ ...p, receipts: { ...p.receipts, [requestId]: job.gems ?? null } }));
  }
  return job;
}

export async function trackSheet(projectId: string, index: number, requestId: string) {
  if (tracking.has(requestId)) return;
  tracking.add(requestId);
  setSheet(projectId, index, { requestId, status: "pending" });
  try {
    const job = await poll(projectId, requestId, "image");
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
    const at = getProject(projectId)?.sheets?.findIndex((s) => s?.requestId === requestId) ?? -1;
    if (at >= 0)
      setSheet(projectId, at, { requestId, status: "failed", interrupted: uncertain(error), error: message(error) });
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
      style: styleOf(project),
      cast: given.map(({ name, look, voice }) => ({ name, look, voice })),
      previous: project.recap,
    });
    // The user's characters lead the cast, so their sheets line up with the first entries.
    // A sheet carried over from an earlier scene is already drawn; an uploaded one is on its way.
    patchProject(projectId, (p) => ({
      ...p,
      script,
      sheets: script.characters.map((_, i): Sheet | null => {
        const member = given[i];
        if (member?.url) return { requestId: member.requestId, status: "ready", url: member.url, mage: member.mage };
        return member?.requestId ? { requestId: member.requestId, status: "pending" } : null;
      }),
    }));
    const sheets = Promise.all(
      given.map((member, index) => (member.url || !member.requestId ? undefined : trackSheet(projectId, index, member.requestId))),
    );
    if (getProject(projectId)?.review) return;
    // The page waits for the design sheets, since it is drawn from them.
    await sheets;
    if (getProject(projectId)?.sheets?.some((s) => s?.status === "failed")) {
      patchProject(projectId, (p) => ({ ...p, review: true }));
      return;
    }
    await drawPage(projectId, "First draft");
  } catch (error) {
    patchProject(projectId, (p) => ({ ...p, error: message(error) }));
  } finally {
    tracking.delete(key);
  }
}

const operation = () => crypto.randomUUID();
const uncertain = (e: unknown) =>
  !(e instanceof ApiError) || ["locked", "network", "timeout", "upstream_error", "error", "internal_error"].includes(e.code);

export async function drawPage(projectId: string, note: string, instruction?: string) {
  const project = getProject(projectId);
  if (!project?.script || project.example) return;
  const base = currentVersion(project);
  if (base?.status === "pending") return;
  const edit = instruction && base?.url ? base : undefined;
  const version: PageVersion = {
    id: uid(),
    operation: operation(),
    requestId: "",
    note,
    status: "pending",
    createdAt: Date.now(),
    drawnFrom: edit?.drawnFrom ?? drawKey(project),
    snapshot: edit?.snapshot ?? project.script,
    references: edit?.references ?? designed(project),
    source: base?.id,
    instruction,
  };
  patchProject(projectId, (p) => ({
    ...p,
    versions: [...p.versions, version],
    currentVersionId: version.id,
    error: undefined,
  }));
  await runPage(projectId, version);
}

export async function runPage(id: string, v: PageVersion) {
  const key = "page:" + id + ":" + v.id;
  const project = getProject(id);
  if (!project?.script || tracking.has(key)) return;
  const script = v.snapshot ?? project.script;
  const before = project.versions.find((item) => item.id === v.source)?.url;
  tracking.add(key);
  patchVersion(id, v.id, { interrupted: undefined });
  try {
    let requestId = v.requestId;
    if (!requestId) {
      if (!v.operation || (v.instruction && !before)) throw new ApiError("lost", "Page source unavailable. Please redraw.");
      const response = await post<{ requestId: string }>("/api/page", {
        operation: v.operation,
        script,
        style: styleOf(project),
        sheets: v.references,
        // A fresh draw sees the user's style picture; an edit already has the page to go by.
        styleImage: v.instruction || project.style !== "custom" ? undefined : project.customStyle?.image,
        edit: v.instruction ? { imageUrl: before, instruction: v.instruction } : undefined,
      });
      requestId = response.requestId;
      patchVersion(id, v.id, { requestId });
    }
    const job = await poll(id, requestId, "image");
    if (job.status !== "completed" || !job.url)
      throw new ApiError("draw", job.error?.message ?? "Page failed. Please redraw.");
    const result: Partial<PageVersion> = { status: "ready", readyAt: Date.now(), url: job.url };
    if (before && v.instruction) {
      try {
        const edit = await post<{ script: Script; changed: number[]; warning?: string }>("/api/reconcile", {
          script,
          before,
          after: job.url,
          instruction: v.instruction,
        });
        result.snapshot = edit.script;
        result.references = v.references?.filter((ref) => {
          const look = script.characters.find((c) => c.name === ref.name)?.look;
          return look !== undefined && edit.script.characters.some((c) => c.name === ref.name && c.look === look);
        });
        result.changed = edit.changed;
        result.warning = edit.warning;
      } catch {
        result.warning = "Could not verify the edit. Compare your frames and dialogue with the page before rendering.";
      }
    }
    patchVersion(id, v.id, result);
  } catch (e) {
    if (uncertain(e))
      patchVersion(id, v.id, { interrupted: "Connection interrupted. Resume this draw without starting another." });
    else
      patchProject(id, (p) => ({
        ...p,
        versions: p.versions.filter((item) => item.id !== v.id),
        currentVersionId: p.currentVersionId === v.id ? v.source : p.currentVersionId,
        error: message(e),
      }));
  } finally {
    tracking.delete(key);
  }
}

const filmOf = (id: string, vid: string) => getProject(id)?.films[vid];
function setFilm(id: string, vid: string, change: (film: Film) => Film) {
  patchProject(id, (p) => (p.films[vid] ? { ...p, films: { ...p.films, [vid]: change(p.films[vid]) } } : p));
}
function archive(f?: Film): Film[] {
  if (!f) return [];
  return [...(f.takes.some((t) => t.url) ? [{ ...f, history: undefined }] : []), ...(f.history ?? [])];
}

export function restoreFilm(id: string, vid: string, index = 0) {
  patchProject(id, (p) => {
    const film = p.films[vid];
    if (!film || film.status === "pending" || film.repaint) return p;
    const old = film.history?.[index];
    const films = { ...p.films };
    if (!old) {
      if (film.takes.some((t) => t.url)) return p;
      delete films[vid];
    } else {
      films[vid] = { ...old, history: archive(film).filter((f) => f !== old) };
    }
    return { ...p, filmOptions: old?.options ?? p.filmOptions, films };
  });
}

/** Only a reconciled, local edit can inherit sibling frames. */
export function reusableFrames(project: Project, version: PageVersion, options: FilmOptions) {
  const n = (version.snapshot ?? project.script)?.panels.length ?? 0;
  const prev = project.films[version.id];
  const own = [prev, ...(prev?.history ?? [])].find(
    (f) => f && f.options.format === options.format && f.keyframes.length === n,
  );
  const source = version.source && version.changed && !version.warning ? project.films[version.source] : undefined;
  return Array.from({ length: n }, (_, i) => {
    const inherited =
      source && source.options.format === options.format && !version.changed?.includes(i) ? source.keyframes[i] : undefined;
    const k = own?.keyframes[i] ?? inherited;
    return k?.url ? k : undefined;
  });
}

/**
 * Starts a film. `draft` renders it on the cheap tier and leaves the chosen options alone,
 * so the final render that follows uses them. `flags` are the problems the check found in
 * the take being fixed; they open the shot review on `focus`.
 */
export async function animate(
  id: string,
  options: FilmOptions,
  review = false,
  extra: { draft?: boolean; flags?: Film["flags"]; focus?: number } = {},
) {
  const p = getProject(id);
  const v = p && currentVersion(p);
  if (!p?.script || !v?.url) return;
  const prev = p.films[v.id];
  if (prev?.status === "pending" || prev?.repaint) return;
  const chosen = options;
  if (p.example) {
    // The saved shots can be reviewed and edited freely; nothing new is painted or rendered.
    if (!prev) return;
    options = prev.options;
    review = true;
  } else if (extra.draft) options = draftOptions(options);
  const frames = reusableFrames(p, v, options);
  const same =
    prev &&
    prev.options.format === options.format &&
    prev.options.language === options.language &&
    frames.every((f, i) => f?.url && f.url === prev.keyframes[i]?.url);
  const film: Film = {
    operation: operation(),
    history: archive(prev),
    options,
    review,
    keyframes: frames.map((k) => k ?? { requestId: "", operation: operation() }),
    plan: same ? prev.plan : undefined,
    touched: same ? prev.touched : undefined,
    flags: extra.flags?.length ? extra.flags : undefined,
    focus: extra.focus,
    seconds: filmSeconds(frames.length, options.model),
    takes: [],
    chosen: 0,
    status: "pending",
    createdAt: Date.now(),
  };
  patchProject(id, (project) => ({
    ...project,
    filmOptions: p.example ? project.filmOptions : chosen,
    films: { ...project.films, [v.id]: film },
  }));
  await produceFilm(id, v.id);
}

function inputs(id: string, vid: string) {
  const p = getProject(id)!;
  const v = p.versions.find((v) => v.id === vid)!;
  return { script: v.snapshot ?? p.script!, style: styleOf(p), pageUrl: v.url!, sheets: v.references ?? designed(p) };
}

/** Voices for the film. The cast editor's latest wording wins, since a voice needs no redraw. */
function voices(id: string, vid: string) {
  const p = getProject(id)!;
  return inputs(id, vid).script.characters.flatMap((character) => {
    const voice = (p.script?.characters.find((c) => c.name === character.name)?.voice ?? character.voice)?.trim();
    return voice ? [{ name: character.name, voice }] : [];
  });
}

function setFrame(id: string, vid: string, index: number, patch: Partial<Keyframe>) {
  setFilm(id, vid, (f) => ({ ...f, keyframes: f.keyframes.map((k, i) => (i === index ? { ...k, ...patch } : k)) }));
}

async function paint(id: string, vid: string, index: number) {
  const film = filmOf(id, vid)!;
  const frame = film.keyframes[index];
  if (frame.url || frame.failed) return;
  const v = getProject(id)!.versions.find((v) => v.id === vid)!;
  try {
    let requestId = frame.requestId;
    if (!requestId) {
      if (!frame.operation) throw new ApiError("missing", "Frame submission was interrupted.");
      const result = await post<{ requestId: string }>("/api/keyframes", {
        ...inputs(id, vid),
        index,
        format: film.options.format,
        operation: frame.operation,
        correction: frame.correction || (v.warning || v.changed?.includes(index) ? v.instruction : undefined),
      });
      requestId = result.requestId;
      setFrame(id, vid, index, { requestId });
    }
    const job = await poll(id, requestId, "image");
    if (!job.url || job.status !== "completed") throw new ApiError("frame", job.error?.message ?? "Frame failed.");
    setFrame(id, vid, index, { url: job.url, error: undefined });
  } catch (e) {
    setFrame(id, vid, index, { failed: !uncertain(e), error: message(e) });
  }
}

async function planFilm(id: string, vid: string) {
  const f = filmOf(id, vid)!;
  const { plan } = await post<{ plan: Plan }>("/api/plan", {
    ...inputs(id, vid),
    keyframes: f.keyframes.map((k) => k.url),
    options: f.options,
  });
  if (plan.shots.length !== f.keyframes.length) throw new ApiError("plan", "The shots do not match the page.");
  return plan;
}

async function produceFilm(id: string, vid: string) {
  const key = "film:" + id + ":" + vid;
  const f = filmOf(id, vid);
  if (!f || tracking.has(key)) return;
  tracking.add(key);
  try {
    if (f.takes.length) {
      await Promise.all(f.takes.map((t, i) => (t.status === "pending" ? runTake(id, vid, i) : undefined)));
      return;
    }
    if (!f.keyframes.length) throw new ApiError("legacy", "This older draft was interrupted. Start a new film.");
    await Promise.all(f.keyframes.map((_, i) => paint(id, vid, i)));
    const current = filmOf(id, vid)!;
    const incomplete = current.keyframes.filter((k) => !k.url);
    if (incomplete.length) {
      setFilm(id, vid, (g) => ({
        ...g,
        status: incomplete.some((k) => k.failed) ? "failed" : "paused",
        error: incomplete[0].error,
      }));
      return;
    }
    const plan = current.plan ?? (await planFilm(id, vid));
    if (!current.seconds) setFilm(id, vid, (g) => ({ ...g, seconds: filmSeconds(plan.shots.length, g.options.model) }));
    const v = getProject(id)!.versions.find((v) => v.id === vid)!;
    const review = current.review || !!plan.concerns?.length || plan.fallback || !!v.warning || !v.snapshot;
    setFilm(id, vid, (g) => ({ ...g, plan, status: review ? "review" : "pending" }));
    if (!review) await beginTakes(id, vid);
  } catch (e) {
    setFilm(id, vid, (g) => ({ ...g, status: "paused", error: message(e) }));
  } finally {
    tracking.delete(key);
  }
}

async function beginTakes(id: string, vid: string) {
  if (locked(id)) return;
  const f = filmOf(id, vid)!;
  const takes: Take[] = Array.from({ length: f.options.takes }, () => ({
    operation: operation(),
    status: "pending",
    requestId: "",
  }));
  setFilm(id, vid, (g) => ({ ...g, review: false, status: "pending", takes, error: undefined }));
  await Promise.all(takes.map((_, index) => runTake(id, vid, index)));
}

/** Renders the reviewed shots. With `draft`, on the cheap tier; the chosen options stay for the final. */
export async function approveShots(id: string, draft = false) {
  const p = getProject(id);
  const v = p && currentVersion(p);
  const film = v && p?.films[v.id];
  if (!v || !film?.plan || film.status !== "review" || film.repaint || film.keyframes.some((k) => !k.url)) return;
  if (p.example) return;
  if (draft)
    setFilm(id, v.id, (f) => {
      const options = draftOptions(f.options);
      return { ...f, options, seconds: filmSeconds(f.keyframes.length, options.model) };
    });
  await beginTakes(id, v.id);
}

export function editPlan(id: string, vid: string, change: (plan: Plan) => Plan) {
  setFilm(id, vid, (f) => {
    if (!f.plan || f.repaint) return f;
    const plan = change(f.plan);
    const touched = { ...f.touched };
    plan.shots.forEach((shot, i) => {
      for (const field of Object.keys(shot) as (keyof typeof shot)[]) {
        if (shot[field] !== f.plan!.shots[i][field]) touched[i] = [...new Set([...(touched[i] ?? []), field])];
      }
    });
    return { ...f, plan, touched };
  });
}

export async function redoKeyframe(id: string, vid: string, index: number, correction = "") {
  const f = filmOf(id, vid);
  const old = f?.keyframes[index];
  if (!f?.plan || f.status !== "review" || f.repaint || !old?.url || locked(id)) return;
  const op = operation();
  setFilm(id, vid, (g) => ({
    ...g,
    repaint: { index, old, correction, operation: op },
    error: undefined,
    keyframes: g.keyframes.map((k, i) => (i === index ? { operation: op, requestId: "", correction } : k)),
  }));
  await finishRepaint(id, vid);
}

async function finishRepaint(id: string, vid: string) {
  const key = "repaint:" + id + ":" + vid;
  const f = filmOf(id, vid);
  if (!f?.repaint || !f.plan || tracking.has(key)) return;
  const { index, old } = f.repaint;
  tracking.add(key);
  try {
    await paint(id, vid, index);
    const k = filmOf(id, vid)!.keyframes[index];
    if (!k.url) {
      if (!k.failed) {
        setFilm(id, vid, (g) => ({ ...g, error: "Repaint interrupted. Resume or restore the previous frame." }));
        return;
      }
      throw new ApiError("frame", k.error ?? "Repaint failed.");
    }
    const updated = await planFilm(id, vid);
    const shots = f.plan.shots.map((shot, i) => {
      if (Math.abs(i - index) > 1 || updated.fallback) return shot;
      const next = { ...updated.shots[i], line: shot.line };
      for (const field of f.touched?.[i] ?? []) Object.assign(next, { [field]: shot[field as keyof typeof shot] });
      return next;
    });
    setFilm(id, vid, (g) => ({
      ...g,
      repaint: undefined,
      plan: { ...f.plan!, shots, concerns: updated.concerns, fallback: updated.fallback },
      error: updated.fallback ? "Replanning unavailable. Verify this shot and its neighbors." : undefined,
    }));
  } catch (e) {
    setFilm(id, vid, (g) => ({
      ...g,
      repaint: undefined,
      keyframes: g.keyframes.map((k, i) => (i === index ? old : k)),
      error: message(e),
    }));
  } finally {
    tracking.delete(key);
  }
}
export function recoverRepaint(id: string, vid: string, rollback: boolean) {
  const f = filmOf(id, vid);
  if (!f?.repaint || !f.error || tracking.has("repaint:" + id + ":" + vid)) return;
  const { index, old } = f.repaint;
  setFilm(id, vid, (g) => ({
    ...g,
    error: undefined,
    repaint: rollback ? undefined : g.repaint,
    keyframes: g.keyframes.map((k, i) => (rollback && i === index ? old : k)),
  }));
  if (!rollback) void finishRepaint(id, vid);
}

function setTake(id: string, vid: string, index: number, change: Partial<Take>) {
  setFilm(id, vid, (f) => {
    const takes = f.takes.map((t, i) => (i === index ? { ...t, ...change } : t));
    const first = takes.findIndex((t) => t.status === "ready");
    const chosen = takes[f.chosen]?.url ? f.chosen : Math.max(0, first);
    const status = takes.some((t) => t.status === "pending")
      ? "pending"
      : first >= 0
        ? "ready"
        : takes.some((t) => t.status === "paused")
          ? "paused"
          : "failed";
    return { ...f, takes, chosen, status, error: first < 0 ? takes.find((t) => t.error)?.error : undefined };
  });
}
export function rateTake(id: string, vid: string, index: number, changes: Pick<Take, "kept" | "editConfirmed">) {
  setTake(id, vid, index, changes);
}

async function runTake(id: string, vid: string, index: number) {
  const key = "take:" + id + ":" + vid + ":" + index;
  const film = filmOf(id, vid)!;
  const take = film.takes[index];
  if (tracking.has(key) || take.status !== "pending") return;
  tracking.add(key);
  try {
    let requestId = take.requestId;
    if (!requestId) {
      if (!take.operation) throw new ApiError("legacy", "Missing submission ID. Choose a new take.");
      const result = await post<{ requestId: string; seconds: number }>("/api/video", {
        style: styleOf(getProject(id)!),
        plan: film.plan,
        keyframes: film.keyframes.map((k) => k.url),
        options: film.options,
        voices: voices(id, vid),
        operation: take.operation,
      });
      requestId = result.requestId;
      setTake(id, vid, index, { requestId });
    }
    const job = await poll(id, requestId, "video");
    if (!job.url || job.status !== "completed") throw new ApiError("video", job.error?.message ?? "Take failed.");
    setTake(id, vid, index, { url: job.url, status: "ready", error: undefined });
    void checkTake(id, vid, index);
  } catch (e) {
    setTake(id, vid, index, { status: uncertain(e) ? "paused" : "failed", error: message(e) });
  } finally {
    tracking.delete(key);
  }
}

/** Resume unconfirmed jobs with the same IDs. Only confirmed failures need fresh ones. */
export function retryFilm(id: string, vid: string, index?: number) {
  const f = filmOf(id, vid);
  if (!f || f.status === "pending" || f.status === "review" || tracking.has("film:" + id + ":" + vid)) return;
  if (locked(id)) return;
  if (!f.keyframes.length) return;
  const retry = (t: Take, i: number) =>
    (index === undefined || i === index) && (t.status === "paused" || t.status === "failed");
  setFilm(id, vid, (g) => ({
    ...g,
    status: "pending",
    error: undefined,
    review: g.review || !g.takes.length,
    keyframes: g.keyframes.map((k) => (k.failed ? { requestId: "", operation: operation(), correction: k.correction } : k)),
    takes: g.takes.map((t, i) =>
      retry(t, i)
        ? {
            status: "pending",
            requestId: t.status === "paused" ? t.requestId : "",
            operation: t.status === "paused" ? t.operation : operation(),
          }
        : t,
    ),
  }));
  void produceFilm(id, vid);
}

/** A check may finish while a different render is selected. Match by job ID. */
async function checkTake(id: string, vid: string, index: number) {
  const film = filmOf(id, vid);
  const take = film?.takes[index];
  if (!film?.plan || !take?.url || take.check?.status === "done") return;
  const key = "check:" + take.requestId;
  if (tracking.has(key)) return;
  tracking.add(key);
  const update = (changes: Partial<Take>) => {
    const patch = (f: Film) => ({
      ...f,
      takes: f.takes.map((t) => (t.requestId === take.requestId ? { ...t, ...changes } : t)),
    });
    setFilm(id, vid, (f) => ({ ...patch(f), history: f.history?.map(patch) }));
  };
  const blank = { issues: [], missing: [] };
  update({ check: { ...blank, status: "checking" } });
  try {
    const planned = panelStarts(film.plan, film.seconds, film.keyframes.length);
    const { starts, approximate, strips } = await analyzeFilm(
      take.url,
      planned,
      film.keyframes.map((k) => k.url!),
    ).catch(() => ({ starts: planned, approximate: true, strips: [] }));
    update({ starts, approximate });
    const found = await post<FilmCheck>("/api/check", {
      filmUrl: take.url,
      plan: film.plan,
      listen: film.options.language === "en",
      starts,
      approximate,
      strips,
    });
    update({ check: { ...found, status: "done", visual: strips.length ? found.visual : "failed" } });
  } catch {
    update({ check: { ...blank, status: "done", visual: "failed", dialogue: "failed" } });
  } finally {
    tracking.delete(key);
  }
}

export function resume(id: string) {
  const p = getProject(id);
  if (!p) return;
  if (!p.script) {
    if (tracking.has("start:" + id)) return;
    if (p.preparingCast)
      patchProject(id, (g) => ({
        ...g,
        preparingCast: false,
        review: true,
        given: g.castRequests?.flatMap((c) =>
          c.requestId && c.look ? [{ requestId: c.requestId, look: c.look, name: c.name }] : [],
        ),
        error:
          "Upload interrupted. Continue to review the characters that were accepted. Reattach missing pictures in the storyboard.",
      }));
    else if (!p.error) void writeScript(id);
    return;
  }
  if (!p.versions.length && !p.review && !p.error && !tracking.has("script:" + id)) {
    // A reload between script completion and the first draw should surface
    // the storyboard instead of silently purchasing a page or hanging.
    patchProject(id, (g) => ({ ...g, review: true }));
  }
  p.sheets?.forEach((s, i) => {
    if (s?.status === "pending" && s.requestId) void trackSheet(id, i, s.requestId);
    else if (s?.status === "pending" && !tracking.has("design:" + id + ":" + i)) setSheet(id, i, null);
  });
  for (const v of p.versions) if (v.status === "pending") void runPage(id, v);
  for (const [vid, f] of Object.entries(p.films)) {
    if (f.repaint && !f.error) void finishRepaint(id, vid);
    else if (f.status === "pending") {
      if (!f.operation && !f.takes.length)
        setFilm(id, vid, (g) => ({
          ...g,
          status: "failed",
          error: "Interrupted older job. Check the original result before purchasing another.",
        }));
      else void produceFilm(id, vid);
    }
    f.takes.forEach((t, i) => {
      if (t.url && (!t.check || t.check.status === "checking")) void checkTake(id, vid, i);
    });
  }
}
