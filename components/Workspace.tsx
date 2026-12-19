"use client";

import { ArrowRight, ArrowUp, Check, Download, Link2, RotateCw, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  animate,
  approveStoryboard,
  drawKey,
  drawPage,
  recast,
  remixExample,
  removePage,
  resume,
  reviseStoryboard,
  revisePage,
  undoRewrite,
  writeScript,
  reusableFrames,
  runPage,
  styleOf,
} from "@/lib/client/actions";
import { downloadUrl } from "@/lib/client/api";
import { ask } from "@/lib/client/confirm";
import { describeBox, type PanelBox } from "@/lib/client/panels";
import { shareLink } from "@/lib/client/share";
import { currentVersion, patchProject, useStore } from "@/lib/client/store";
import { exampleRebuilt } from "@/lib/examples";
import { DEFAULT_FILM_OPTIONS, GEMS, panelStarts } from "@/lib/film";
import { GALLERY } from "@/lib/gallery";
import { seriesPages } from "@/lib/series";
import { getStyle } from "@/lib/styles";
import { subtitleCues } from "@/lib/subtitles";
import type { Project, Script } from "@/lib/types";
import { CastEditor } from "./CastEditor";
import { ContinuePanel } from "./ContinuePanel";
import { ExportPanel } from "./ExportPanel";
import { FilmScreen } from "./FilmScreen";
import { usePlayback } from "./Playback";
import { PageSheet } from "./PageSheet";
import { StoryboardEditor } from "./StoryboardEditor";
import { StoryStrip } from "./StoryStrip";

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "koma";

const heading = "text-sm font-medium uppercase tracking-[0.2em] text-fog";

/** Sets the tab title when `message` appears while the tab is in the background, until the user comes back. */
function useTitleAlert(message: string | null) {
  useEffect(() => {
    if (!message || !document.hidden) return;
    const original = document.title;
    document.title = message;
    const restore = () => {
      if (!document.hidden) document.title = original;
    };
    document.addEventListener("visibilitychange", restore);
    return () => {
      document.title = original;
      document.removeEventListener("visibilitychange", restore);
    };
  }, [message]);
}

export function Workspace({ project }: { project: Project }) {
  const [instruction, setInstruction] = useState("");
  const [target, setTarget] = useState<{ index: number; box: PanelBox } | null>(null);
  const [manualLink, setManualLink] = useState<string>();
  const [copied, setCopied] = useState(false);
  const refineInput = useRef<HTMLInputElement>(null);
  useEffect(() => resume(project.id), [project.id]);

  // The other pages of this story, to step between them.
  const { projects } = useStore();
  const pages = seriesPages(projects, project.series?.id);
  const [editing, setEditing] = useState(false);
  const [rewriting, setRewriting] = useState(false);
  const [note, setNote] = useState("");
  // The cast and storyboard are what the page was drawn from, so they are shown, not tucked away.
  const [boardOpen, setBoardOpen] = useState(true);
  // A saved example: explore the page, film, shot plan and check, but generate nothing.
  const locked = !!project.example;
  const version = currentVersion(project);
  const page = version?.status === "ready" ? version : undefined;
  const script = page?.snapshot ?? project.script;
  const drawing = version?.status === "pending";
  const previous = drawing ? project.versions.find((v) => v.id === version.source) : undefined;
  const film = version && project.films[version.id];
  const options = project.filmOptions ?? DEFAULT_FILM_OPTIONS;
  const take = film?.takes[film.chosen];
  const starts = useMemo(
    () => take?.starts ?? (film && take?.url ? panelStarts(film.plan, film.seconds, film.keyframes.length) : undefined),
    [film, take],
  );
  const playback = usePlayback(take?.url, starts);
  // A saved example has subtitles timed to its sound. Otherwise each line gets its shot,
  // and a film voiced in another language is subtitled with the page's own wording.
  const example = GALLERY.find((g) => g.slug === project.example);
  const cues = useMemo(() => {
    if (example) return example.cues;
    if (!film || !take?.url) return undefined;
    return subtitleCues(film.plan, starts, film.seconds, film.options.language === "en" ? undefined : script);
  }, [example, film, take?.url, starts, script]);
  const playing = !!take?.url && !editing;
  const needed = page ? reusableFrames(project, page, options).filter((k) => !k).length : 0;
  const name = slug(script?.title ?? "koma");
  const extension = page?.url?.match(/\.(png|jpe?g|webp)(\?|$)/i)?.[1] ?? "png";
  const firstDrawFailed = Boolean(project.error) && !version;
  const reviewing = Boolean(project.review && script && !version);
  const designing = (project.sheets ?? []).some((sheet) => sheet?.status === "pending");
  // Something is on its way that a removal would orphan.
  const working =
    designing || rewriting || drawing || !script || Object.values(project.films).some((f) => f.status === "pending" || !!f.repaint);
  // The storyboard or cast has been edited since this page was drawn.
  const stale = Boolean(page?.drawnFrom && script && page.drawnFrom !== drawKey(project));

  // Films take minutes, so the tab title says when something is waiting for the user.
  useTitleAlert(
    film?.status === "ready"
      ? "● Film ready · Koma"
      : film?.status === "review"
        ? "● Shots ready to review · Koma"
        : page && !film
          ? "● Page ready · Koma"
          : null,
  );

  const refine = () => {
    setManualLink(undefined);
    setEditing(false);
    const text = instruction.trim();
    if (text.length < 2 || !page) return;
    setInstruction("");
    setTarget(null);
    // A note on the whole page may be about the story or about the drawing: the director reads
    // it and either rewrites the storyboard or sends it to be painted. A panel is always painted.
    if (!target) return void revisePage(project.id, text);
    const where = `${describeBox(target.box)}, panel ${target.index + 1} in reading order`;
    void drawPage(project.id, `Panel ${target.index + 1}: ${text}`, `In ${where}: ${text}`);
  };

  return (
    <main
      // The page column is sized from the viewport height so the sheet and its controls fit one screen.
      style={{ "--sheet": "clamp(20rem, calc((100dvh - 17rem) * 2 / 3), 32rem)" } as React.CSSProperties}
      data-follow={playing}
      className="studio-grid mx-auto grid w-full max-w-7xl flex-1 content-start gap-x-14 gap-y-7 px-5 pb-16 pt-2 sm:px-8 lg:grid-cols-[var(--sheet)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]"
    >
      <header className="lg:col-start-2">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-seal">
          {getStyle(styleOf(project)).plain}
          {script && ` · ${script.panels.length} panels`}
        </p>
        {(pages.length > 1 || (project.story?.beats.length ?? 0) > 1) && (
          <StoryStrip pages={pages} current={project.id} beats={project.story?.beats} />
        )}
        <h1 className="mt-3 font-display text-4xl uppercase leading-none sm:text-6xl">
          {script?.title ?? <span className="text-ash">Untitled scene</span>}
        </h1>
        <p className="mt-4 line-clamp-4 max-w-2xl text-lg text-fog">
          {script?.logline ?? (project.pages && !project.story ? `Planning ${project.pages} pages. ` : "") + project.idea}
        </p>
        {script && (
          <Steps
            project={project}
            script={script}
            page={drawing ? "Drawing" : page ? "Drawn" : reviewing ? "Next" : "Waiting"}
            film={take?.url ? "Ready" : film?.status === "pending" ? "Rendering" : film?.status === "review" ? "Shots to review" : "Not yet"}
            onOpen={(id) => {
              setBoardOpen(true);
              // After the section has opened, so there is somewhere to scroll to.
              requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
            }}
          />
        )}
        {locked && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ash bg-coal px-4 py-3 text-sm">
            <p className="min-w-0 flex-1 basis-72 text-fog">
              <b className="font-medium text-paper">Saved example.</b> This is what made the film: the storyboard, the
              keyframes, the shot plan and the check. Tap a panel, open the shot plan, read the flags. Nothing here
              spends gems.
            </p>
            <button
              type="button"
              onClick={() => remixExample(project.id)}
              title="Starts your own scene from this storyboard. You can change it before anything is drawn."
              className="flex shrink-0 items-center gap-2 rounded-full bg-seal px-4 py-2 font-medium text-ink transition hover:brightness-110"
            >
              Remix this scene
              <ArrowRight className="size-4" />
            </button>
          </div>
        )}
      </header>

      <section
        aria-label="Manga page"
        className="lg:sticky lg:top-6 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:self-start"
      >
        <div className="studio-paper">
          <PageSheet
            script={script}
            version={version}
            previousUrl={previous?.url}
            since={version?.createdAt ?? project.createdAt}
            review={reviewing}
            error={firstDrawFailed ? project.error : undefined}
            onRetry={() => (script ? void drawPage(project.id, "First draft") : void writeScript(project.id))}
            playback={playing ? { active: playback.active, seek: playback.seek, count: starts?.length } : undefined}
            target={target?.index}
            onTarget={(next) => {
              setTarget(next);
              if (next) refineInput.current?.focus();
            }}
          />
        </div>
        <div className="studio-tools">
          {version?.interrupted && (
            <button className="mt-3 text-sm text-orange-300" onClick={() => void runPage(project.id, version)}>
              {version.interrupted} Resume →
            </button>
          )}
          {take?.url && (
            <div className="mt-3 flex items-center justify-between gap-3 text-sm">
              <span className="text-fog">{playing ? "Tap a panel to play" : "Select a panel to change"}</span>
              <button
                hidden={locked}
                className="underline"
                onClick={() => {
                  setEditing(!editing);
                  setTarget(null);
                  playback.video.current?.pause();
                }}
              >
                {playing ? "Edit panels" : "Follow film"}
              </button>
            </div>
          )}
          {page?.warning && <p className="mt-3 text-sm text-orange-300">{page.warning}</p>}
          {page?.routed === "story" && (
            <p className="mt-3 text-sm text-fog">
              <b className="font-medium text-paper">Story note.</b> The storyboard was rewritten and this page drawn from it.
              The page before it is in the versions below.
            </p>
          )}
          {project.error && !firstDrawFailed && (
            <p className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-seal/40 bg-seal/10 px-3.5 py-2.5 text-sm">
              {project.error}
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => patchProject(project.id, (p) => ({ ...p, error: undefined }))}
              >
                <X className="size-4 text-fog" />
              </button>
            </p>
          )}

          {reviewing ? (
            <>
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  const text = note.trim();
                  if (text.length < 2 || rewriting) return;
                  setRewriting(true);
                  await reviseStoryboard(project.id, text);
                  setRewriting(false);
                  setNote("");
                }}
                className="mt-4 flex items-center gap-2 rounded-full border border-ash bg-coal py-1.5 pl-2 pr-1.5 transition focus-within:border-fog"
              >
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  disabled={rewriting || designing}
                  maxLength={600}
                  placeholder={rewriting ? "Rewriting the storyboard…" : "A note for the editor on this whole page"}
                  aria-label="A note for the editor on this storyboard"
                  className="min-w-0 flex-1 bg-transparent py-1.5 pl-3 outline-none placeholder:text-fog/60 disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={rewriting || designing || note.trim().length < 2}
                  aria-label="Rewrite the storyboard"
                  title="The editor rewrites every panel of this page to follow your note. The cast stays as it is. Free."
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-paper text-ink transition disabled:bg-ash disabled:text-fog"
                >
                  {rewriting ? <span className="size-2 animate-pulse rounded-full bg-seal" /> : <ArrowUp className="size-4" />}
                </button>
              </form>
              <p className="mt-1.5 text-xs text-fog">
                Rewrites the whole storyboard, such as “more suspense, no reveal yet” or “open on the hero alone”. Free.
                {project.undo && !rewriting && (
                  <button type="button" className="ml-2 underline hover:text-paper" onClick={() => undoRewrite(project.id)}>
                    Undo the last rewrite
                  </button>
                )}
              </p>
              <p className="mt-3 text-sm text-fog">
                Or change the cast and any single panel on the right, then draw the page.
              </p>
            </>
          ) : locked ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {page?.url && (
                <a
                  href={downloadUrl(page.url, `${name}-page.${extension}`)}
                  download={`${name}-page.${extension}`}
                  className="flex items-center gap-2 rounded-full border border-ash px-4 py-2 text-sm transition hover:border-fog"
                >
                  <Download className="size-4" />
                  Download page
                </a>
              )}
            </div>
          ) : (
            <>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  refine();
                }}
                className="mt-4 flex items-center gap-2 rounded-full border border-ash bg-coal py-1.5 pl-2 pr-1.5 transition focus-within:border-fog"
              >
                {target && (
                  <button
                    type="button"
                    title="Apply to the whole page instead"
                    onClick={() => setTarget(null)}
                    className="flex shrink-0 items-center gap-1 rounded-full bg-seal py-1 pl-2.5 pr-1.5 text-xs font-medium text-ink"
                  >
                    Panel {target.index + 1}
                    <X className="size-3.5" />
                  </button>
                )}
                <input
                  ref={refineInput}
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value)}
                  disabled={!page}
                  maxLength={400}
                  onFocus={() => {
                    if (take?.url) setEditing(true);
                  }}
                  placeholder={target ? `Change panel ${target.index + 1}` : "A note on the story or the drawing, or click a panel"}
                  aria-label="Give a note on the page"
                  className="min-w-0 flex-1 bg-transparent py-1.5 pl-3 outline-none placeholder:text-fog/60 disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!page || instruction.trim().length < 2}
                  aria-label="Apply change"
                  title={
                    target
                      ? `Repaints this panel, about ${GEMS.edit} gems`
                      : `A note on how something looks is painted into the page, about ${GEMS.edit} gems. A note on what happens rewrites the storyboard and draws the page again, about ${GEMS.page}.`
                  }
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-paper text-ink transition disabled:bg-ash disabled:text-fog"
                >
                  <ArrowUp className="size-4" />
                </button>
              </form>

              {page && (
                <p className="mt-1.5 text-xs text-fog">
                  Edit · {GEMS.edit} gems　 Redraw · {GEMS.page} gems
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!page}
                  title={`A fresh drawing from the storyboard, about ${GEMS.page} gems`}
                  onClick={() => void drawPage(project.id, stale ? "Redraw from storyboard" : "Redraw")}
                  className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm transition disabled:opacity-40 ${
                    stale ? "border-seal bg-seal text-ink" : "border-ash enabled:hover:border-fog"
                  }`}
                >
                  <RotateCw className="size-4" />
                  {stale ? "Redraw with your changes" : "Redraw"}
                </button>
                {page?.url && (
                  <a
                    href={downloadUrl(page.url, `${name}-page.${extension}`)}
                    download={`${name}-page.${extension}`}
                    className="flex items-center gap-2 rounded-full border border-ash px-4 py-2 text-sm transition hover:border-fog"
                  >
                    <Download className="size-4" />
                    Download page
                  </a>
                )}
                {page?.url && (
                  <button
                    type="button"
                    title="Public link includes the original idea, page and selected film. Expires in 30 days."
                    onClick={async () => {
                      const link = await shareLink(project);
                      if (!link) return;
                      try {
                        await navigator.clipboard.writeText(link);
                        setManualLink(undefined);
                      } catch {
                        setManualLink(link);
                        return;
                      }
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="flex items-center gap-2 rounded-full border border-ash px-4 py-2 text-sm transition hover:border-fog"
                  >
                    {copied ? <Check className="size-4" /> : <Link2 className="size-4" />}
                    {copied ? "Link copied" : "Share"}
                  </button>
                )}
              </div>
              {manualLink && (
                <input
                  readOnly
                  aria-label="Copy this link"
                  value={manualLink}
                  className="mt-2 w-full text-sm"
                  onFocus={(e) => e.target.select()}
                />
              )}
              {page && <p className="mt-2 text-xs text-fog">Share includes your idea and results · Save within 30 days.</p>}
            </>
          )}

          {project.versions.length > 1 && (
            <ol aria-label="Versions" className="mt-5 flex gap-2.5 overflow-x-auto pb-1">
              {project.versions.map((v, index) => (
                <li key={v.id}>
                  <button
                    type="button"
                    title={v.note}
                    aria-label={`Version ${index + 1}: ${v.note}`}
                    aria-current={v.id === version?.id}
                    onClick={() => {
                      setTarget(null);
                      setEditing(false);
                      setInstruction("");
                      setManualLink(undefined);
                      patchProject(project.id, (p) => ({ ...p, currentVersionId: v.id }));
                    }}
                    className={`tone relative block aspect-[2/3] w-12 overflow-hidden rounded-sm bg-paper outline-2 outline-offset-2 transition ${
                      v.id === version?.id ? "outline-seal" : "opacity-60 outline-transparent hover:opacity-100"
                    }`}
                  >
                    {v.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={v.url} alt="" className="size-full object-cover" />
                    ) : (
                      <span className="inking absolute inset-0" />
                    )}
                  </button>
                </li>
              ))}
            </ol>
          )}
          {!locked && (
            <button
              type="button"
              disabled={working}
              title={working ? "Wait for what is being made to finish" : "Removes this page, its drawings and its films from this browser"}
              onClick={() => {
                void ask({
                  title: project.series ? `Remove page ${project.series.page}?` : "Remove this scene?",
                  body: `Its storyboard, drawings and films are removed from this browser. This cannot be undone.${
                    pages.length > 1 ? " The pages after it move up one." : ""
                  }`,
                  confirm: "Remove",
                  danger: true,
                }).then((go) => go && removePage(project.id));
              }}
              className="mt-5 flex items-center gap-1.5 text-xs text-fog transition enabled:hover:text-paper disabled:opacity-40"
            >
              <Trash2 className="size-3.5" />
              {project.series ? "Remove this page" : "Remove this scene"}
            </button>
          )}
        </div>
      </section>

      {reviewing ? (
        <section aria-label="Storyboard" className="lg:col-start-2">
          <div id="cast" className="flex scroll-mt-6 flex-wrap items-center justify-between gap-2">
            <h2 className={heading}>Cast</h2>
            <button
              type="button"
              disabled={designing || rewriting}
              title="Writes every panel again around the cast as it stands, so a character you added or changed is in the story. Free. Your panel edits are replaced."
              onClick={async () => {
                setRewriting(true);
                await recast(project.id);
                setRewriting(false);
              }}
              className="rounded-full border border-ash px-3 py-1.5 text-xs transition enabled:hover:border-fog disabled:opacity-50"
            >
              {rewriting ? "Rewriting the story…" : "Rewrite the story around this cast"}
            </button>
          </div>
          <div className="mt-3">
            <CastEditor project={project} />
          </div>
          <h2 id="storyboard" className={`${heading} mt-8 scroll-mt-6`}>Storyboard</h2>
          <div className="mt-3">
            <StoryboardEditor project={project} />
          </div>
          <div className="sticky bottom-0 -mx-2 mt-6 flex items-center justify-end gap-4 bg-gradient-to-t from-ink via-ink to-transparent px-2 pb-4 pt-8">
            {designing && <span className="text-sm text-fog">Finishing the character designs</span>}
            <button
              type="button"
              disabled={designing}
              onClick={() => void approveStoryboard(project.id)}
              className="flex items-center gap-2 rounded-full bg-seal px-6 py-3 font-medium text-ink transition enabled:hover:brightness-110 disabled:opacity-40"
            >
              Draw the page
              <ArrowRight className="size-4" />
            </button>
          </div>
          <p className="text-right text-xs text-fog">About {GEMS.page} gems</p>
        </section>
      ) : (
        <section aria-label="Anime film" className="lg:col-start-2">
          <FilmScreen
            key={version?.id}
            playback={playback}
            script={script}
            edit={page?.instruction}
            locked={locked}
            onRemix={() => remixExample(project.id)}
            warning={
              page?.warning ??
              (exampleRebuilt(project.example)
                ? "This film was rendered before shot plans were saved. The plan here is rebuilt from the storyboard, so it is close to what the film was given, not a copy."
                : page && !page.snapshot
                  ? "This older page has no saved storyboard. Check the plan against the drawing."
                  : undefined)
            }
            needed={needed}
            projectId={project.id}
            versionId={version?.id}
            pageUrl={page?.url}
            film={film}
            options={options}
            shots={script?.panels.length ?? 0}
            fileName={`${name}-film.mp4`}
            cues={cues}
            onOptions={(next) => patchProject(project.id, (p) => ({ ...p, filmOptions: next }))}
            onAnimate={(review, extra) => {
              setEditing(false);
              setTarget(null);
              void animate(project.id, options, review, extra);
            }}
            onChoose={(chosen) =>
              patchProject(project.id, (p) =>
                version && p.films[version.id]
                  ? { ...p, films: { ...p.films, [version.id]: { ...p.films[version.id], chosen } } }
                  : p,
              )
            }
          />
          {page?.url && script && (
            <ExportPanel
              key={page.url + (take?.url ?? "")}
              name={name}
              pageUrl={page.url}
              boxes={example?.boxes}
              frames={film?.keyframes.map((k) => k.url) ?? []}
              filmUrl={take?.url}
              starts={starts}
              cues={cues}
              story={{ idea: project.idea, style: styleOf(project), script, plan: film?.plan, film: film?.options }}
            />
          )}
          {page?.url && script && !locked && <ContinuePanel project={project} />}

          {script && (
            <details
              open={boardOpen}
              onToggle={(event) => setBoardOpen(event.currentTarget.open)}
              className="group mt-8 border-t border-ash pt-4"
            >
              <summary className={`${heading} cursor-pointer list-none transition hover:text-paper`}>
                Cast and storyboard <span className="group-open:hidden">+</span>
                <span className="hidden group-open:inline">−</span>
              </summary>
              <p className="mt-3 text-sm text-fog">
                {locked
                  ? "The storyboard and cast this page was drawn from. Changes here stay in this browser."
                  : "The storyboard is a separate draft. Redrawing uses this draft. Animation uses the selected page."}
                {page?.snapshot && !locked && (
                  <button
                    type="button"
                    className="ml-2 underline"
                    onClick={async () => {
                      const go = await ask({
                        title: "Load this page’s storyboard?",
                        body: "The working storyboard and cast are replaced with the ones this page was drawn from.",
                        confirm: "Load it",
                      });
                      if (!go) return;
                      patchProject(project.id, (p) => ({
                        ...p,
                        script: page.snapshot,
                        sheets: page.snapshot!.characters.map((c) => {
                          const ref = page.references?.find((r) => r.name === c.name);
                          return ref ? { url: ref.url, status: "ready" as const, requestId: "" } : null;
                        }),
                      }));
                    }}
                  >
                    Load this page’s storyboard
                  </button>
                )}
              </p>
              <h3 id="cast" className={`${heading} mt-5 scroll-mt-6`}>Cast</h3>
              <div className="mt-3">
                <CastEditor project={project} />
              </div>
              <h3 id="storyboard" className={`${heading} mt-8 scroll-mt-6`}>Storyboard</h3>
              <div className="mt-3">
                <StoryboardEditor project={project} />
              </div>
            </details>
          )}
        </section>
      )}
    </main>
  );
}

/**
 * The order a scene is made in, with where each step stands: the cast and the storyboard are
 * written first, the page is drawn from them, and the film is made from the page. The first
 * two open their part of the page.
 */
function Steps({
  project,
  script,
  page,
  film,
  onOpen,
}: {
  project: Project;
  script: Script;
  page: string;
  film: string;
  onOpen: (id: "cast" | "storyboard") => void;
}) {
  const sheets = project.sheets ?? [];
  const designing = sheets.some((sheet) => sheet?.status === "pending");
  const designed = sheets.filter((sheet) => sheet?.status === "ready").length;
  const step = "flex items-center gap-2 rounded-full border border-ash py-1 pl-1 pr-3 text-left text-xs transition";
  const number = "grid size-5 shrink-0 place-items-center rounded-full bg-ash text-[11px] text-paper";
  const done = (state: string) => state === "Drawn" || state === "Ready";
  return (
    <ol aria-label="How this scene is made" className="mt-4 flex flex-wrap items-center gap-1.5">
      <li>
        <button type="button" title="Open the cast" onClick={() => onOpen("cast")} className={`${step} hover:border-fog`}>
          <span className={number}>1</span>
          <span className="flex -space-x-1.5">
            {script.characters.map((character, index) => {
              const url = sheets[index]?.url;
              return url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={index} src={url} alt="" className="size-5 rounded-full border border-ink object-cover object-right" />
              ) : (
                <span key={index} className="grid size-5 place-items-center rounded-full border border-ink bg-ash text-[10px] text-fog">
                  {character.name.slice(0, 1).toUpperCase()}
                </span>
              );
            })}
          </span>
          <span>
            <b className="font-medium text-paper">Cast</b>{" "}
            <span className="text-fog">
              {designing ? "designing" : designed ? `${designed} of ${script.characters.length} with a sheet` : script.characters.length}
            </span>
          </span>
        </button>
      </li>
      <li>
        <button type="button" title="Open the storyboard" onClick={() => onOpen("storyboard")} className={`${step} hover:border-fog`}>
          <span className={number}>2</span>
          <span>
            <b className="font-medium text-paper">Storyboard</b> <span className="text-fog">{script.panels.length} panels</span>
          </span>
        </button>
      </li>
      {(
        [
          ["Page", page],
          ["Film", film],
        ] as const
      ).map(([name, state], index) => (
        <li key={name} className={`${step} ${done(state) ? "" : "border-dashed"}`}>
          <span className={number}>{index + 3}</span>
          <span>
            <b className={`font-medium ${done(state) ? "text-paper" : "text-fog"}`}>{name}</b> <span className="text-fog">{state.toLowerCase()}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
