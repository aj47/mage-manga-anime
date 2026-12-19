"use client";

import { draftOptions, estimateFilm, filmSeconds, isDraft, panelStarts, type FilmOptions, type Plan } from "../film";
import { exampleProject } from "../examples";
import { appearance, drawnFields, tidy } from "../cast";
import { recap, seriesPages, sharedSheets, type SavedCharacter } from "../series";
import type { StyleInput } from "../styles";
import type { Character, Film, Project, Script, Sheet, Take, PageVersion, Keyframe, FilmCheck } from "../types";
import { ApiError, post, waitForJob } from "./api";
import { saveCharacter } from "./account";
import { analyzeFilm } from "./frames";
import {
  addProject,
  currentVersion,
  getProject,
  getProjects,
  getVoice,
  openProject,
  patchProject,
  patchVersion,
  removeProject,
  setVoice,
  voiceKey,
} from "./store";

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
 * A character made on the first screen: whatever the user filled in, with an optional
 * picture to base them on. `sheet` asks for a design sheet drawn from the description alone.
 */
export interface NewCharacter extends Character {
  image?: string;
  sheet?: boolean;
}
/** A new character, or one saved from an earlier scene, which comes with its design sheet. */
export type CastSeed = NewCharacter | SavedCharacter;
export const isSaved = (member: CastSeed): member is SavedCharacter => "url" in member;
/** Whether a new character gets a design sheet before the story is written. */
export const wantsSheet = (member: CastSeed) =>
  !isSaved(member) && (!!member.image || (!!member.sheet && appearance(member).length >= 8));

/** Just what is written about a character, without the picture or the sheet it travels with. */
const written = ({ name, look, outfit, height, role, personality, voice }: Character): Character =>
  tidy({ name, look, outfit, height, role, personality, voice });

/**
 * Starts a project. With `review`, the flow stops at the storyboard so it can be edited
 * before any art is drawn. With `cast`, the story is written around those characters: one
 * with a picture or a sheet asked for first gets a design sheet, a saved one is used as it
 * is, and the director fills in whatever the user left empty. With more than one page, the
 * idea is first planned as a story and every page is written from its own part of it.
 */
export async function startProject(
  idea: string,
  style: string,
  review = false,
  cast: CastSeed[] = [],
  customStyle?: Project["customStyle"],
  pages = 1,
) {
  const id = uid();
  // Held while the cast is prepared, so `resume` does not start the script without it.
  tracking.add(`start:${id}`);
  const named = cast.map((member, index) => ({ ...member, name: member.name.trim() || `Character ${index + 1}` }));
  const queued = named.filter(wantsSheet) as NewCharacter[];
  const castRequests = queued.map((member) => ({ ...written(member), operation: crypto.randomUUID() }));
  const ready = (member: CastSeed) => (isSaved(member) ? member : { ...written(member), requestId: "" });
  addProject({
    id,
    idea,
    style,
    customStyle: style === "custom" ? customStyle : undefined,
    review,
    castRequests,
    given: named.flatMap((member) => (wantsSheet(member) ? [] : [ready(member)])),
    preparingCast: !!queued.length,
    pages: pages > 1 ? pages : undefined,
    versions: [],
    films: {},
    createdAt: Date.now(),
  });
  if (queued.length) {
    try {
      const results = await Promise.allSettled(
        queued.map(async (member, index) => {
          const { operation } = castRequests[index];
          const { requestId, look, outfit } = await post<{ requestId: string; look: string; outfit: string }>("/api/cast", {
            operation,
            name: member.name,
            look: member.look,
            outfit: member.outfit ?? "",
            image: member.image,
          });
          patchProject(id, (p) => ({
            ...p,
            castRequests: p.castRequests?.map((c, i) => (i === index ? { ...c, look, outfit, requestId } : c)),
          }));
          return { ...written({ ...member, look, outfit }), requestId };
        }),
      );
      // The cast keeps the order it was chosen in, whichever way each character was made.
      let next = 0;
      const given = named.flatMap((member) => {
        if (!wantsSheet(member)) return [ready(member)];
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

/** A scene's cast as the next scene is given it: everything written, and each finished design sheet. */
function carried(source: Project) {
  return (source.script?.characters ?? []).map((character, index) => {
    const sheet = source.sheets?.[index];
    const ready = sheet?.status === "ready" && sheet.url ? sheet : undefined;
    // A character saved to the Mage account is carried by its permanent portrait, which outlives the sheet's 30 days.
    return { ...written(character), requestId: ready?.requestId ?? "", url: ready?.mage?.url ?? ready?.url, mage: ready?.mage };
  });
}

/**
 * Carries a scene's cast into a new one: every character as written, and its design sheet
 * where it has one, plus the style. As the `next` page it joins the scene's series and the
 * director is told the story so far; otherwise it is a new story with the same cast. Either
 * way it stops at the storyboard, so nothing is drawn until approved.
 */
export async function continueStory(sourceId: string, idea: string, next: boolean) {
  const source = getProject(sourceId);
  if (!source?.script || source.example) return;
  const id = uid();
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
  // A page the story planned but never wrote is written from its plan.
  const planned = series && source.story?.beats[series.page - 1];
  addProject({
    id,
    idea: idea.trim() || planned || "Continue the story.",
    style: source.style,
    customStyle: source.customStyle,
    review: true,
    given: carried(source),
    series,
    recap: told,
    story: planned && !idea.trim() ? source.story : undefined,
    versions: [],
    films: {},
    createdAt: Date.now(),
  });
  await writeScript(id);
}

/**
 * Asks the director for three ways the story could go on from the page being shown. Free.
 * Each version of the page gets its own, so a redraw or an edit is followed by new ones.
 * With `more`, the ones already shown are replaced by different ones.
 */
export async function suggestNext(projectId: string, more = false) {
  const project = getProject(projectId);
  const version = project && currentVersion(project);
  if (!project?.script || version?.status !== "ready" || locked(projectId)) return;
  const key = "next:" + projectId + ":" + version.id;
  const shown = project.ideas?.[version.id];
  if (tracking.has(key) || (shown && !more)) return;
  tracking.add(key);
  const keep = (ideas: string[]) => patchProject(projectId, (p) => ({ ...p, ideas: { ...p.ideas, [version.id]: ideas } }));
  try {
    const { next } = await post<{ next: string[] }>("/api/next", {
      script: version.snapshot ?? project.script,
      previous: project.recap,
      avoid: shown ?? [],
    });
    keep(next);
  } catch {
    // Suggestions are a help, not a step: without them the box still takes any idea.
    keep(shown ?? []);
  } finally {
    tracking.delete(key);
  }
}

/**
 * Writes the storyboard again around the cast as it stands, so a character added or changed
 * on the storyboard is written into the panels. Only before the first page is drawn, while
 * rewriting is free.
 */
export async function recast(projectId: string) {
  const project = getProject(projectId);
  if (!project?.script || !project.review || project.versions.length || locked(projectId)) return;
  if (project.sheets?.some((sheet) => sheet?.status === "pending")) return;
  patchProject(projectId, (p) => ({ ...p, given: carried(p).filter((character) => character.name) }));
  await writeScript(projectId);
}

/**
 * Writes the next page of a story planned ahead, as soon as the page before it has its
 * script. Each page starts the one after it, so the whole story is storyboarded in order
 * and every page knows what happened before it.
 */
async function nextPlannedPage(sourceId: string) {
  const source = getProject(sourceId);
  const story = source?.story;
  if (!source?.script || !source.series || !story) return;
  const page = source.series.page + 1;
  const pages = seriesPages(getProjects(), source.series.id);
  if (page > story.beats.length || pages.some((p) => p.series!.page >= page)) return;
  const id = uid();
  addProject(
    {
      id,
      idea: story.beats[page - 1],
      style: source.style,
      customStyle: source.customStyle,
      review: !story.draw,
      given: carried(source),
      series: { id: source.series.id, page },
      recap: recap(pages.flatMap((p) => (p.script ? [p.script] : []))),
      story,
      versions: [],
      films: {},
      createdAt: Date.now(),
    },
    false,
  );
  await writeScript(id);
}

/** Waits until no page of a story has a design sheet on the way, so a page is never drawn without one. */
async function castSettled(seriesId: string) {
  for (let second = 0; second < 300; second++) {
    const busy = seriesPages(getProjects(), seriesId).some(
      (p) => p.preparingCast || p.sheets?.some((sheet) => sheet?.status === "pending"),
    );
    if (!busy) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

/** Gives a page the design sheets drawn on other pages of its story for the same characters. */
function shareSheets(projectId: string) {
  patchProject(projectId, (p) => {
    const sheets = sharedSheets(p, getProjects());
    return sheets === p.sheets ? p : { ...p, sheets };
  });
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
  // A voice, a role or a personality is not drawn, so changing one never makes the page out of date.
  const drawn = project.script && { ...project.script, characters: project.script.characters.map(drawnFields) };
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
    // A sheet keeps the record of what it was drawn from through every status it passes.
    const was = sheets[index];
    sheets[index] = sheet && !sheet.drawnFrom && was?.drawnFrom && was.requestId === sheet.requestId ? { ...sheet, drawnFrom: was.drawnFrom } : sheet;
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
  const saved = await saveCharacter({ name: character.name.trim() || "Character", look: appearance(character), voice: character.voice, image: sheet.url });
  patchProject(projectId, (p) => ({
    ...p,
    sheets: p.sheets?.map((s, i) =>
      s && i === index && s.url === sheet.url ? { ...s, mage: { id: saved.id, handle: saved.handle, url: saved.url } } : s,
    ),
  }));
}

/**
 * The earlier sheet a redo is drawn from, when only the outfit has changed since: the body
 * is as the sheet shows it, so the face is kept and the character is dressed again.
 */
export function keepsFace(project: Project, index: number) {
  const character = project.script?.characters[index];
  const sheet = project.sheets?.[index];
  const outfit = character?.outfit?.trim() ?? "";
  if (!character || sheet?.status !== "ready" || !sheet.url?.startsWith("https://") || !sheet.drawnFrom) return undefined;
  return outfit && sheet.drawnFrom.look === character.look.trim() && sheet.drawnFrom.outfit !== outfit ? sheet.url : undefined;
}

/**
 * Draws a character's design sheet, from their written look and outfit or from an uploaded
 * picture. With a picture, the server also rewrites the look and outfit to match it.
 */
export async function designCharacter(projectId: string, index: number, image?: string) {
  const project = getProject(projectId);
  const character = project?.script?.characters[index];
  if (!project || !character || locked(projectId)) return;
  const guard = "design:" + projectId + ":" + index;
  if (tracking.has(guard)) return;
  tracking.add(guard);
  const sheet = image ? undefined : keepsFace(project, index);
  setSheet(projectId, index, { requestId: "", status: "pending" });
  try {
    const { requestId, look, outfit } = await post<{ requestId: string; look: string; outfit: string }>("/api/cast", {
      operation: crypto.randomUUID(),
      name: character.name.trim() || "Character",
      // A picture is read for the look and the outfit, and what it shows replaces what was written.
      look: image ? "" : character.look,
      outfit: image ? "" : (character.outfit ?? ""),
      image,
      sheet,
    });
    if (image) {
      editScript(projectId, (s) => ({
        ...s,
        characters: s.characters.map((c, i) => (i === index ? tidy({ ...c, look, outfit }) : c)),
      }));
    }
    setSheet(projectId, index, { requestId, status: "pending", drawnFrom: { look: look.trim(), outfit: outfit.trim() } });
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
  let project = getProject(projectId);
  const key = `script:${projectId}`;
  if (!project || tracking.has(key)) return;
  tracking.add(key);
  patchProject(projectId, (p) => ({ ...p, error: undefined }));
  try {
    const given = project.given ?? [];
    const cast = given.map(written);
    if (project.pages && !project.story) {
      // A story of several pages is planned first: what happens on each page.
      const { beats } = await post<{ beats: string[] }>("/api/outline", { idea: project.idea, pages: project.pages, cast });
      const draw = !getProject(projectId)?.review;
      patchProject(projectId, (p) => ({ ...p, series: p.series ?? { id: uid(), page: 1 }, story: { idea: p.idea, beats, draw } }));
      project = getProject(projectId) ?? project;
    }
    const at = project.series?.page ?? 0;
    const story = project.story && at >= 1 && at <= project.story.beats.length ? project.story : undefined;
    const { script } = await post<{ script: Script }>("/api/script", {
      idea: story ? story.beats[at - 1] : project.idea,
      style: styleOf(project),
      cast,
      previous: project.recap,
      plan: story && { idea: story.idea, beats: story.beats, page: at },
    });
    // The user's characters lead the cast, so their sheets line up with the first entries.
    // A sheet carried over from an earlier scene is already drawn; an uploaded one is on its way.
    patchProject(projectId, (p) => ({
      ...p,
      script,
      sheets: script.characters.map((_, i): Sheet | null => {
        const member = given[i];
        const drawnFrom = member && { look: member.look.trim(), outfit: member.outfit?.trim() ?? "" };
        if (member?.url) return { requestId: member.requestId, status: "ready", url: member.url, drawnFrom, mage: member.mage };
        return member?.requestId ? { requestId: member.requestId, status: "pending", drawnFrom } : null;
      }),
    }));
    const sheets = Promise.all(
      given.map((member, index) => (member.url || !member.requestId ? undefined : trackSheet(projectId, index, member.requestId))),
    );
    // A story drawn in one go gets a design sheet for everyone on its first page, because
    // a sheet is what keeps a character looking the same from page to page.
    const designs =
      story?.draw && at === 1 && !getProject(projectId)?.review
        ? Promise.all(script.characters.map((_, index) => (given[index]?.requestId ? undefined : designCharacter(projectId, index))))
        : undefined;
    if (story) void nextPlannedPage(projectId);
    if (getProject(projectId)?.review) return;
    // The page waits for the design sheets, since it is drawn from them.
    await sheets;
    await designs;
    if (story && project.series) {
      await castSettled(project.series.id);
      shareSheets(projectId);
    }
    // A reload or a failed sheet in the meantime has put the page back on its storyboard.
    if (getProject(projectId)?.review) return;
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
  shareSheets(projectId);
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

/**
 * Gives the editor a note on the storyboard: the whole page is rewritten to follow it, with
 * the cast kept as it is. Free, since nothing is drawn. The storyboard from before is kept,
 * so the rewrite can be undone.
 */
export async function reviseStoryboard(projectId: string, note: string) {
  const project = getProject(projectId);
  const key = "revise:" + projectId;
  if (!project?.script || locked(projectId) || tracking.has(key)) return;
  tracking.add(key);
  patchProject(projectId, (p) => ({ ...p, error: undefined }));
  const before = project.script;
  try {
    const { script } = await post<{ kind: "story"; script: Script }>("/api/revise", {
      script: before,
      instruction: note,
      previous: project.recap,
      rewrite: true,
    });
    patchProject(projectId, (p) => ({ ...p, script, undo: before }));
  } catch (error) {
    patchProject(projectId, (p) => ({ ...p, error: message(error) }));
  } finally {
    tracking.delete(key);
  }
}

/**
 * Removes a page for good: its storyboard, drawings and films in this browser. In a story,
 * the pages after it move up one, and a planned story drops that page from its plan, so
 * nothing writes it again.
 */
export function removePage(projectId: string) {
  const project = getProject(projectId);
  if (!project) return;
  const at = project.series?.page;
  const others = seriesPages(getProjects(), project.series?.id).filter((p) => p.id !== projectId);
  removeProject(projectId);
  if (!at) return;
  // The story's cover moves with it to whichever page is now first.
  if (project.cover && others[0]) patchProject(others[0].id, (p) => ({ ...p, cover: p.cover ?? project.cover }));
  for (const other of others)
    patchProject(other.id, (p) => ({
      ...p,
      series: p.series && p.series.page > at ? { ...p.series, page: p.series.page - 1 } : p.series,
      story: p.story && at <= p.story.beats.length ? { ...p.story, beats: p.story.beats.filter((_, i) => i !== at - 1) } : p.story,
    }));
  // Land on the page before it, or the one that took its place.
  const neighbour = [...others].reverse().find((p) => p.series!.page < at) ?? others[0];
  openProject(neighbour?.id ?? null);
}

/** Takes back the editor's last rewrite of the storyboard. */
export function undoRewrite(projectId: string) {
  patchProject(projectId, (p) => (p.undo ? { ...p, script: p.undo, undo: undefined } : p));
}

/**
 * Acts on a note about the finished page. The director reads it first: a note about how
 * something looks is painted into the page as it is, and a note about what happens gets the
 * storyboard rewritten and the page drawn again from it, because an image model told to
 * change as little as possible cannot move a pay-off or rewrite a line.
 */
export async function revisePage(projectId: string, note: string) {
  const project = getProject(projectId);
  const base = project && currentVersion(project);
  if (!project?.script || project.example || base?.status !== "ready" || !base.url) return;
  const version: PageVersion = {
    id: uid(),
    operation: operation(),
    requestId: "",
    note,
    revise: note,
    status: "pending",
    createdAt: Date.now(),
    drawnFrom: base.drawnFrom,
    snapshot: base.snapshot ?? project.script,
    references: base.references ?? designed(project),
    source: base.id,
  };
  patchProject(projectId, (p) => ({ ...p, versions: [...p.versions, version], currentVersionId: version.id, error: undefined }));
  await runPage(projectId, version);
}

export async function runPage(id: string, given: PageVersion) {
  const key = "page:" + id + ":" + given.id;
  let project = getProject(id);
  if (!project?.script || tracking.has(key)) return;
  let v = given;
  const before = project.versions.find((item) => item.id === v.source)?.url;
  tracking.add(key);
  patchVersion(id, v.id, { interrupted: undefined });
  try {
    let requestId = v.requestId;
    if (!requestId && v.revise && !v.routed) {
      const route = await post<{ kind: "drawing" } | { kind: "story"; script: Script }>("/api/revise", {
        script: v.snapshot ?? project.script,
        instruction: v.revise,
        previous: project.recap,
      });
      if (route.kind === "story") {
        // The rewritten storyboard becomes the working one, and the page is a fresh draw from it.
        patchProject(id, (p) => ({ ...p, script: route.script }));
        shareSheets(id);
        project = getProject(id) ?? project;
        v = { ...v, routed: "story", snapshot: route.script, references: designed(project), drawnFrom: drawKey(project) };
      } else {
        v = { ...v, routed: "drawing", instruction: v.revise };
      }
      patchVersion(id, v.id, v);
    }
    const script = v.snapshot ?? project.script!;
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
          const before = script.characters.find((c) => c.name === ref.name);
          return !!before && edit.script.characters.some((c) => c.name === ref.name && appearance(c) === appearance(before));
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

/**
 * The pages of a story that a whole-story run would animate: drawn, with nothing being made,
 * and without a film yet. A final run also takes the pages that only have a draft.
 */
export function pagesToAnimate(pages: Project[], draft = false) {
  return pages.filter((p) => {
    const v = currentVersion(p);
    if (p.example || v?.status !== "ready" || !v.url) return false;
    const film = p.films[v.id];
    if (!film) return true;
    return !draft && film.status === "ready" && !film.repaint && isDraft(film.options);
  });
}

/** A story's cover and the page that holds it. The cover is kept on the story's first page. */
export function storyCover(pages: Project[]) {
  const host = pages.find((p) => p.cover);
  return host ? { host, cover: host.cover! } : undefined;
}

/** Follows a cover that is being drawn until it is ready or has failed. */
export async function trackCover(hostId: string) {
  const cover = getProject(hostId)?.cover;
  const key = "cover:" + hostId;
  if (cover?.status !== "pending" || !cover.requestId || tracking.has(key)) return;
  tracking.add(key);
  try {
    const job = await poll(hostId, cover.requestId, "image");
    patchProject(hostId, (p) =>
      p.cover?.requestId !== cover.requestId
        ? p
        : {
            ...p,
            cover:
              job.status === "completed" && job.url
                ? { ...p.cover, status: "ready", url: job.url }
                : { ...p.cover, status: "failed", error: job.error?.message ?? "The cover could not be drawn. Try again." },
          },
    );
  } catch {
    // Left pending: the next time the story is opened it is followed again.
  } finally {
    tracking.delete(key);
  }
}

/**
 * Draws the cover of a whole story: the director names it, unless `title` is given, and
 * briefs one illustration from the pages; it is drawn from the cast's design sheets and the
 * story's style, with the title lettered on. An earlier cover is replaced.
 */
export async function makeCover(pages: Project[], title?: string) {
  const first = pages.find((p) => p.script);
  if (!first?.script || locked(first.id)) return;
  const key = "cover-start:" + first.id;
  if (tracking.has(key)) return;
  tracking.add(key);
  // The cover lives on the first page, so there is only ever one.
  for (const page of pages) if (page.id !== first.id && page.cover) patchProject(page.id, (p) => ({ ...p, cover: undefined }));
  shareSheets(first.id);
  const host = getProject(first.id) ?? first;
  patchProject(host.id, (p) => ({ ...p, cover: { title: title?.trim() || p.cover?.title || "", requestId: "", status: "pending" } }));
  try {
    const drawn = await post<{ requestId: string; title: string }>("/api/cover", {
      operation: operation(),
      title: title?.trim() || undefined,
      pages: pages.flatMap((p) => {
        const script = currentVersion(p)?.snapshot ?? p.script;
        return script ? [{ title: script.title, logline: script.logline }] : [];
      }),
      cast: host.script!.characters.map(written).filter((character) => character.name),
      style: styleOf(host),
      sheets: designed(host),
      styleImage: host.style === "custom" ? host.customStyle?.image : undefined,
    });
    patchProject(host.id, (p) => ({ ...p, cover: { title: drawn.title, requestId: drawn.requestId, status: "pending" } }));
  } catch (error) {
    patchProject(host.id, (p) => ({ ...p, cover: { title: p.cover?.title ?? "", requestId: "", status: "failed", error: message(error) } }));
  } finally {
    tracking.delete(key);
  }
  await trackCover(host.id);
}

/** The pages of a story whose shots are painted and planned and are waiting for a go-ahead to render. */
export function pagesWaiting(pages: Project[]) {
  return pages.filter((p) => {
    const v = currentVersion(p);
    const film = v && p.films[v.id];
    return !p.example && film?.status === "review" && !!film.plan && !film.repaint && film.keyframes.every((k) => k.url);
  });
}

/** What rendering those waiting films would cost: their frames are already painted. */
export function waitingFilmCost(pages: Project[]) {
  return pagesWaiting(pages).reduce((sum, p) => {
    const film = p.films[currentVersion(p)!.id];
    return sum + estimateFilm(film.options, film.keyframes.length, 0);
  }, 0);
}

/** Renders every film of a story that is waiting on its shot review, as planned. */
export async function renderWaiting(pages: Project[]) {
  await Promise.all(pagesWaiting(pages).map((p) => approveShots(p.id)));
}

/** What animating one page would cost and how long its film is, with the frames it can reuse left out. */
export function pageFilmCost(project: Project, options: FilmOptions, draft = false) {
  const chosen = draft ? draftOptions(options) : options;
  const frames = reusableFrames(project, currentVersion(project)!, chosen);
  return { gems: estimateFilm(chosen, frames.length, frames.filter((k) => !k).length), seconds: filmSeconds(frames.length, chosen.model) };
}

/** What animating those pages would cost in all. */
export function storyFilmCost(pages: Project[], options: FilmOptions, draft = false) {
  return pagesToAnimate(pages, draft).reduce((sum, p) => sum + pageFilmCost(p, options, draft).gems, 0);
}

/** How many pages of a story are animated at once. */
export const STORY_PAGES_AT_ONCE = 3;

/**
 * Animates every page of a story that has no film yet, with one set of options. Each page
 * still gets its own film, made the same way as from its own screen. Three pages are worked
 * on at a time: at most 18 keyframes painting at once, inside Mage's limit of 20 jobs in flight.
 */
export async function animateStory(pages: Project[], options: FilmOptions, draft = false) {
  const queue = pagesToAnimate(pages, draft).map((p) => p.id);
  const worker = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) await animate(id, options, false, { draft });
  };
  await Promise.all(Array.from({ length: STORY_PAGES_AT_ONCE }, worker));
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
    // A voice the user has sampled is sent as its saved clip, so the film sounds like the sample.
    const handle = getVoice(character.name, voice)?.handle;
    return voice ? [{ name: character.name, voice, ...(handle ? { handle } : {}) }] : [];
  });
}

/** The line a voice sample speaks: the character's first line on the page, or a greeting. */
export function sampleLine(script: Script, name: string) {
  const spoken = script.panels.flatMap((panel) => panel.dialogue).find((d) => d.speaker.trim().toLowerCase() === name.trim().toLowerCase());
  return spoken?.line.trim() || `Hi, I'm ${name.trim()}. This is how I sound.`;
}

/**
 * Makes a five-second sample of a character's voice from the description of how they
 * sound, speaking a line of theirs. When it is ready it is saved on Mage, and from then on
 * films voice the character from that clip. Asking again replaces it with another take.
 */
export async function sampleVoice(projectId: string, index: number) {
  const project = getProject(projectId);
  const character = project?.script?.characters[index];
  const voice = character?.voice?.trim();
  if (!project?.script || !character?.name.trim() || !voice || locked(projectId)) return;
  const key = voiceKey(character.name, voice);
  if (tracking.has("voice:" + key)) return;
  tracking.add("voice:" + key);
  const before = getVoice(character.name, voice);
  const line = sampleLine(project.script, character.name);
  setVoice(key, { status: "pending", requestId: "", line, url: before?.url, handle: before?.handle, reference: before?.reference });
  try {
    const { requestId } = await post<{ requestId: string }>("/api/voice", {
      operation: operation(),
      name: character.name.trim(),
      voice,
      personality: character.personality,
      line,
    });
    const job = await waitForJob(requestId, "image");
    if (job.status !== "completed" || !job.url) throw new ApiError("voice", job.error?.message ?? "The voice could not be made. Try again.");
    let saved: { id?: string; handle?: string } = {};
    try {
      // Mock results are local files; only a real clip can be saved on Mage.
      if (job.url.startsWith("https://")) saved = await post("/api/voice", { name: character.name.trim(), keep: job.url, replace: before?.reference });
    } catch {
      // The sample still plays; the film falls back to the written description.
    }
    setVoice(key, { status: "ready", requestId, line, url: job.url, handle: saved.handle, reference: saved.id });
  } catch (error) {
    setVoice(key, { status: "failed", requestId: "", line, url: before?.url, handle: before?.handle, reference: before?.reference, error: message(error) });
  } finally {
    tracking.delete("voice:" + key);
  }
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
    // The director's doubts about the shots stop the film only when the user asked to be
    // stopped. Otherwise they are kept with the plan and shown beside the film.
    const doubts = !!plan.concerns?.length || !!plan.fallback || !!v.warning || !v.snapshot;
    const review = current.review || (!!current.options.pause && doubts);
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
        given: [
          ...(g.given ?? []),
          ...(g.castRequests ?? []).flatMap((c) =>
            c.requestId && c.look ? [{ ...written({ ...c, look: c.look }), requestId: c.requestId }] : [],
          ),
        ],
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
  shareSheets(id);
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
