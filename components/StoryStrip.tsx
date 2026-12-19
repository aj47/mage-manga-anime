"use client";

import { BookOpen, ChevronLeft, ChevronRight, Download, ImagePlus, Play, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  animateStory,
  approveStoryboard,
  makeCover,
  pageFilmCost,
  pagesToAnimate,
  pagesWaiting,
  renderWaiting,
  storyCover,
  storyFilmCost,
  STORY_PAGES_AT_ONCE,
  trackCover,
  waitingFilmCost,
} from "@/lib/client/actions";
import { ask } from "@/lib/client/confirm";
import { filmsZip, joinFilms, mangaPdf } from "@/lib/client/export";
import { BurnUnsupported, saveAs } from "@/lib/client/subtitles";
import { currentVersion, openProject } from "@/lib/client/store";
import { Elapsed } from "./Elapsed";
import { DEFAULT_FILM_OPTIONS, draftOptions, draftSaves, filmModel, renderWait, FORMATS, GEMS, gems, isDraft, LANGUAGES } from "@/lib/film";
import type { Project } from "@/lib/types";

const drawnPage = (project: Project) => [...project.versions].reverse().find((v) => v.url)?.url;

/** A still to stand for a page's film: its first keyframe. */
function posterOf(project: Project) {
  const version = currentVersion(project);
  return (version && project.films[version.id])?.keyframes[0]?.url;
}

/** The take of a page's film that is being shown, if it has one. */
function filmOf(project: Project) {
  const version = currentVersion(project);
  const film = version && project.films[version.id];
  return film?.takes[film.chosen]?.url;
}

function stateOf(project: Project) {
  if (project.error && !project.script) return "Could not be written";
  if (!project.script) return "Writing";
  if (project.versions.some((v) => v.status === "pending")) return "Drawing";
  const version = currentVersion(project);
  const film = version && project.films[version.id];
  if (film?.status === "pending" || film?.repaint) return "Animating";
  if (film?.status === "review") return "Shots to review";
  if (film?.status === "failed" || film?.status === "paused") return "Film needs attention";
  if (drawnPage(project)) return filmOf(project) ? (film && isDraft(film.options) ? "Draft film" : "Film ready") : "Drawn";
  if (project.sheets?.some((sheet) => sheet?.status === "pending")) return "Designing the cast";
  return "Storyboard";
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "koma";

/** The size most messaging and social apps take a video at without squeezing it again. */
const SHARE_BYTES = 25 * 1000 * 1000;

const pill = "flex items-center gap-1.5 rounded-full border border-ash px-3 py-1.5 transition enabled:hover:border-fog disabled:opacity-50";
const rowLabel = "w-[4.75rem] shrink-0 pt-1.5 text-[11px] uppercase tracking-[0.18em] text-fog";

/**
 * Everything that is about the whole story and not one page of it, in a panel of its own:
 * the cover and the pages side by side with where each one stands, then reading and
 * watching, making (the cover, every page, every film) and downloading (the manga as one
 * PDF, the films as one zip). `beats` are the pages a planned story still has to write.
 */
export function StoryStrip({ pages, current, beats = [] }: { pages: Project[]; current: string; beats?: string[] }) {
  const [view, setView] = useState<"read" | "watch" | null>(null);
  const [covering, setCovering] = useState(false);
  const [saving, setSaving] = useState<{ what: "manga" | "films" | "film" | "share"; progress: number } | null>(null);
  const [saveError, setSaveError] = useState<boolean | string>(false);
  const total = Math.max(pages.length, beats.length);
  const drawn = pages.filter(drawnPage);
  const films = pages.filter(filmOf);
  // Pages waiting on their storyboard can be drawn together once the cast is settled.
  const waiting = pages.filter((p) => p.review && p.script && !p.versions.length);
  const designing = pages.some((p) => p.sheets?.some((sheet) => sheet?.status === "pending"));
  // The whole story is animated with the options chosen on the page that is open.
  const open = pages.find((p) => p.id === current);
  const options = open?.filmOptions ?? DEFAULT_FILM_OPTIONS;
  const final = pagesToAnimate(pages);
  // Films that stopped on their shot review can be sent to render together.
  const held = pagesWaiting(pages);
  // What is being animated across the whole story, so the open page is not mistaken for all of it.
  const filming = pages.flatMap((p) => {
    const version = currentVersion(p);
    const film = version && p.films[version.id];
    return film && (film.status === "pending" || film.repaint) ? [{ page: p.series?.page ?? 0, film }] : [];
  });
  const started = Math.min(...filming.map((f) => f.film.createdAt));
  const drafts = draftSaves(options, 5) ? pagesToAnimate(pages, true) : [];
  const found = storyCover(pages);
  const cover = found?.cover;
  const hostId = found?.host.id;
  // A cover that was being drawn when the tab was closed is picked up again.
  useEffect(() => {
    if (hostId && cover?.status === "pending") void trackCover(hostId);
  }, [hostId, cover?.status, cover?.requestId]);
  const title = cover?.title || pages[0]?.script?.title || "Story";
  const locked = pages.some((p) => p.example);
  const save = async (what: "manga" | "films" | "film" | "share") => {
    setSaving({ what, progress: 0 });
    setSaveError(false);
    try {
      const onProgress = (progress: number) => setSaving({ what, progress });
      const blob =
        what === "manga"
          ? await mangaPdf([...(cover?.url ? [cover.url] : []), ...drawn.map((p) => drawnPage(p)!)], title, onProgress)
          : what === "film" || what === "share"
            ? await joinFilms(films.map((p) => filmOf(p)!), onProgress, what === "share" ? SHARE_BYTES : undefined)
            : await filmsZip(
              films.map((p) => ({ name: `page-${p.series?.page}-${slug(p.script?.title ?? "film")}.mp4`, url: filmOf(p)! })),
              onProgress,
            );
      const url = URL.createObjectURL(blob);
      saveAs(url, `${slug(title)}${what === "manga" ? ".pdf" : what === "film" ? ".mp4" : what === "share" ? "-share.mp4" : "-films.zip"}`);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      setSaveError(
        error instanceof BurnUnsupported
          ? "This browser cannot join films. Download them as a zip instead."
          : error instanceof Error && error.message
            ? `That could not be made: ${error.message}`
            : true,
      );
    } finally {
      setSaving(null);
    }
  };
  const animateAll = async (draft: boolean) => {
    const list = draft ? drafts : final;
    const used = draft ? draftOptions(options) : options;
    const count = `${list.length} page${list.length === 1 ? "" : "s"}`;
    // Measured on single films: about a minute of keyframes and shot planning, then the
    // model's own render time (about two minutes for Muse Video 2 or a draft, five for Cherry 2 Pro).
    const minutes = draft ? 2 : filmModel(options.model).minutes;
    const [low, high] = [minutes + 1, Math.ceil(minutes * 1.8) + 1];
    const rounds = Math.ceil(list.length / STORY_PAGES_AT_ONCE);
    const go = await ask({
      title: `${draft ? "Draft" : "Animate"} ${count}?`,
      confirm: `${draft ? "Draft" : "Animate"} ${count} · ~${gems(storyFilmCost(pages, options, draft))} gems`,
      body: (
        <>
          <ul className="divide-y divide-ash rounded-lg border border-ash">
            {list.map((p) => {
              const film = pageFilmCost(p, options, draft);
              return (
                <li key={p.id} className="flex items-baseline justify-between gap-3 px-3 py-2">
                  <span className="min-w-0 truncate">
                    <b className="font-medium text-paper">Page {p.series?.page}</b> · {p.script?.title}
                  </span>
                  <span className="shrink-0">
                    {film.seconds}s · ~{gems(film.gems)} gems
                  </span>
                </li>
              );
            })}
          </ul>
          <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
            <dt>Total</dt>
            <dd className="text-paper">~{gems(storyFilmCost(pages, options, draft))} gems</dd>
            <dt>Settings</dt>
            <dd className="text-paper">
              {[
                filmModel(used.model).label,
                used.resolution,
                FORMATS.find((f) => f.id === used.format)?.label,
                LANGUAGES.find((l) => l.id === used.language)?.label,
              ].join(" · ")}
            </dd>
            <dt>Time</dt>
            <dd className="text-paper">
              About {low * rounds} to {high * rounds} minutes
              {list.length > 1 && (rounds === 1 ? ", since the pages render at the same time" : `, ${STORY_PAGES_AT_ONCE} pages at a time`)}
            </dd>
          </dl>
          <p className="mt-3">
            Each page gets its own film with sound. You can keep working while they render, and “Watch the story” plays them in
            order.{!draft && " A draft of the story first costs far less and shows the staging and the cuts."}
          </p>
        </>
      ),
    });
    if (go) void animateStory(pages, options, draft);
  };

  return (
    <>
      <section aria-label="The whole story" className="mt-3 rounded-xl border border-ash bg-coal/70 p-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xs font-medium uppercase tracking-[0.2em] text-seal">The whole story</h2>
          <p className="min-w-0 truncate text-xs text-fog">
            {cover?.title ? `${cover.title} · ` : ""}
            {total} pages · {drawn.length} drawn · {films.length} filmed
          </p>
        </div>
        <ol className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
          <li className="w-20 shrink-0">
            <button
              type="button"
              disabled={locked || cover?.status === "pending" || (!cover?.url && !pages.some((p) => p.script))}
              title={cover?.url ? "Open the story from its cover" : "Have a cover drawn for the whole manga, with its title on it"}
              onClick={() => (cover?.url ? setView("read") : setCovering(true))}
              className="block w-full text-left opacity-90 transition enabled:hover:opacity-100"
            >
              <span
                className={`relative grid aspect-[2/3] place-items-center overflow-hidden rounded-md ${
                  cover?.url ? "bg-paper" : "border border-dashed border-fog/60 bg-coal text-fog"
                }`}
              >
                {cover?.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={cover.url} alt={`Cover: ${cover.title}`} className="size-full object-cover" />
                ) : cover?.status === "pending" ? (
                  <span className="inking absolute inset-0 opacity-30" />
                ) : (
                  <ImagePlus className="size-5" />
                )}
              </span>
              <span className="mt-1.5 block truncate text-xs text-paper/90">Cover</span>
              <span className="block truncate text-[11px] text-fog">
                {cover?.status === "pending" ? "Drawing" : cover?.url ? "Ready" : cover?.status === "failed" ? "Failed" : "Make one"}
              </span>
            </button>
          </li>
        {Array.from({ length: total }, (_, index) => {
          const page = pages.find((p) => p.series?.page === index + 1);
          const url = page && drawnPage(page);
          return (
            <li key={index} className="w-20 shrink-0">
              <button
                type="button"
                disabled={!page}
                aria-current={page?.id === current ? "page" : undefined}
                title={page ? (page.script?.logline ?? page.idea) : beats[index]}
                onClick={() => page && openProject(page.id)}
                className={`block w-full text-left transition ${page?.id === current ? "" : "opacity-70 enabled:hover:opacity-100"}`}
              >
                <span
                  className={`relative block aspect-[2/3] overflow-hidden rounded-md outline-2 outline-offset-2 ${
                    page?.id === current ? "outline-seal" : "outline-transparent"
                  } ${url ? "bg-paper" : "border border-dashed border-ash bg-coal"}`}
                >
                  {url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={url} alt="" className="size-full object-cover" loading="lazy" />
                  ) : (
                    <span className="grid size-full place-items-center font-display text-3xl text-fog/50">{index + 1}</span>
                  )}
                  {page && !page.script && !page.error && <span className="inking absolute inset-0 opacity-30" />}
                  {page && filming.some((f) => f.page === index + 1) && (
                    <span className="absolute inset-0 grid place-items-center bg-ink/55">
                      <span className="size-2.5 animate-pulse rounded-full bg-seal" />
                    </span>
                  )}
                  {page && filmOf(page) && !filming.some((f) => f.page === index + 1) && (
                    <span className="absolute bottom-1 right-1 grid size-5 place-items-center rounded-full bg-ink/85 text-paper">
                      <Play className="size-2.5" fill="currentColor" />
                    </span>
                  )}
                </span>
                <span className="mt-1.5 block truncate text-xs text-paper/90">Page {index + 1}</span>
                <span className="block truncate text-[11px] text-fog">{page ? stateOf(page) : "Planned"}</span>
              </button>
            </li>
          );
        })}
        </ol>
        {filming.length > 0 && (
        <p role="status" className="mt-2 flex flex-wrap items-center gap-x-2 rounded-lg border border-seal/40 bg-seal/10 px-3 py-2 text-sm">
          <span className="size-2 animate-pulse rounded-full bg-seal" />
          <b className="font-medium">
            {filming.length === 1
              ? `Animating page ${filming[0].page}`
              : `Animating ${filming.length} pages at once: ${filming.map((f) => f.page).join(", ")}`}
          </b>
          <span className="text-fog">
            <Elapsed since={started} /> · {films.length} of {drawn.length} films ready
            {held.length > 0 && ` · ${held.length} waiting on a shot review`}. Each page shows its own progress when you open it.
          </span>
        </p>
      )}
        {cover?.status === "failed" && <p className="mt-2 text-sm text-orange-300">{cover.error}</p>}
        <div className="mt-3 space-y-2 border-t border-ash pt-3 text-xs">
          {(drawn.length > 0 || films.length > 0) && (
            <div className="flex gap-2">
              <span className={rowLabel}>Open</span>
              <div className="flex flex-wrap items-center gap-2">
                {drawn.length > 0 && (
                  <button type="button" onClick={() => setView("read")} className={pill}>
                    <BookOpen className="size-3.5" /> Read the story
                  </button>
                )}
                {films.length > 0 && (
                  <button type="button" onClick={() => setView("watch")} className={pill}>
                    <Play className="size-3.5" /> Watch the story
                  </button>
                )}
              </div>
            </div>
          )}
          {!locked && (
            <div className="flex gap-2">
              <span className={rowLabel}>Make</span>
              <div className="flex flex-wrap items-center gap-2">
        {waiting.length > 1 && (
          <button
            type="button"
            disabled={designing}
            title="Draws every page that is still a storyboard, from the cast and panels as they stand"
            onClick={() => waiting.forEach((p) => void approveStoryboard(p.id))}
            className={pill}
          >
            Draw all {waiting.length} storyboards · about {(waiting.length * GEMS.page).toLocaleString("en-US")} gems
          </button>
        )}
        {held.length > 0 && (
          <button
            type="button"
            title="These films stopped on their shot review. This renders each one as planned."
            onClick={async () => {
              const count = `${held.length} film${held.length === 1 ? "" : "s"}`;
              const go = await ask({
                title: `Render ${count}?`,
                confirm: `Render ${count} · ~${gems(waitingFilmCost(pages))} gems`,
                body: (
                  <>
                    <p>
                      {held.length === 1 ? "This page has" : "These pages have"} painted frames and a shot plan, and stopped
                      for a look before the render: {held.map((p) => `page ${p.series?.page}`).join(", ")}.
                    </p>
                    <p className="mt-2">
                      Each is rendered as planned, at the same time, {renderWait(options)}. To change a shot first, open
                      that page instead.
                    </p>
                  </>
                ),
              });
              if (go) void renderWaiting(pages);
            }}
            className="flex items-center gap-1.5 rounded-full bg-seal px-3 py-1.5 font-semibold text-ink transition hover:brightness-110"
          >
            <Play className="size-3.5" fill="currentColor" /> Render {held.length} waiting film{held.length === 1 ? "" : "s"} · ~
            {gems(waitingFilmCost(pages))} gems
          </button>
        )}
        {drawn.length > 1 && final.length > 0 && (
          <button
            type="button"
            title="Animates every drawn page that has no film yet, with the film options of the page that is open. Each page gets its own film."
            onClick={() => void animateAll(false)}
            className="flex items-center gap-1.5 rounded-full bg-seal px-3 py-1.5 font-semibold text-ink transition hover:brightness-110"
          >
            <Play className="size-3.5" fill="currentColor" /> Animate the story · ~{gems(storyFilmCost(pages, options))} gems
          </button>
        )}
        {drawn.length > 1 && drafts.length > 0 && (
          <button
            type="button"
            title="Cherry 2 at 480p for every page without a film. Check the staging, the cuts and the dialogue of the whole story before paying for the final."
            onClick={() => void animateAll(true)}
            className="rounded-full border border-ash px-3 py-1.5 transition hover:border-fog"
          >
            Draft the story · ~{gems(storyFilmCost(pages, options, true))} gems
          </button>
        )}
                <button
                  type="button"
                  disabled={cover?.status === "pending" || !pages.some((p) => p.script)}
                  title="One illustration for the whole manga with its title lettered on it, drawn from the cast's design sheets"
                  onClick={() => setCovering(true)}
                  className={pill}
                >
                  <ImagePlus className="size-3.5" /> {cover?.status === "pending" ? "Drawing the cover" : cover ? "Redo the cover" : "Make a cover"}
                </button>
              </div>
            </div>
          )}
          {drawn.length > 0 && (
            <div className="flex gap-2">
              <span className={rowLabel}>Download</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!!saving}
                  title={`The whole manga as one PDF: ${cover?.url ? "the cover, then " : ""}every drawn page in order, at full quality`}
                  onClick={() => void save("manga")}
                  className={pill}
                >
                  <Download className="size-3.5" />
                  {saving?.what === "manga"
                    ? `Building the PDF ${Math.round(saving.progress * 100)}%`
                    : `Manga · PDF · ${drawn.length + (cover?.url ? 1 : 0)} pages`}
                </button>
                {films.length > 0 && (
                  <button
                    type="button"
                    disabled={!!saving}
                    title={`The whole story as one video: ${films.length === 1 ? "its film" : `its ${films.length} films joined in page order`}, with sound. Made in this browser, which takes a few minutes: keep the tab open and in front.`}
                    onClick={() => void save("film")}
                    className={pill}
                  >
                    <Download className="size-3.5" />
                    {saving?.what === "film" ? `Joining the films ${Math.round(saving.progress * 100)}%` : "Whole film · MP4"}
                  </button>
                )}
                {films.length > 0 && (
                  <button
                    type="button"
                    disabled={!!saving}
                    title="The whole film again, kept under 25 MB so it can be sent in a message or posted. A long story is made 720p to fit."
                    onClick={() => void save("share")}
                    className={pill}
                  >
                    <Download className="size-3.5" />
                    {saving?.what === "share" ? `Making the share copy ${Math.round(saving.progress * 100)}%` : "Share copy · under 25 MB"}
                  </button>
                )}
                {films.length > 1 && (
                  <button
                    type="button"
                    disabled={!!saving}
                    title="Every film of the story in one zip, named in page order"
                    onClick={() => void save("films")}
                    className={pill}
                  >
                    <Download className="size-3.5" />
                    {saving?.what === "films" ? `Packing the films ${Math.round(saving.progress * 100)}%` : `Films · zip · ${films.length}`}
                  </button>
                )}
                {!cover?.url && <span className="text-fog">No cover yet, so the PDF starts on page 1.</span>}
                {saveError && (
                  <span className="text-orange-300">
                    {typeof saveError === "string" ? saveError : "That could not be made. A file may no longer be available: results are kept for 30 days."}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
      {open?.series && (
        <p className="mt-5 text-xs font-medium uppercase tracking-[0.2em] text-fog">
          This page · Page {open.series.page} of {total}
        </p>
      )}
      {view && (
        <StoryView pages={view === "read" ? drawn : films} mode={view} cover={view === "read" ? cover : undefined} onClose={() => setView(null)} />
      )}
      {covering && <CoverDialog pages={pages} cover={cover} custom={open?.style === "custom"} onClose={() => setCovering(false)} />}
    </>
  );
}

/** Asks for the title of the manga before its cover is drawn, since the title is lettered into the picture. */
function CoverDialog({
  pages,
  cover,
  custom,
  onClose,
}: {
  pages: Project[];
  cover?: Project["cover"];
  custom: boolean;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(cover?.title ?? "");
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div
      className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-ink/80 p-4 backdrop-blur-sm"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Make a cover"
        onSubmit={(event) => {
          event.preventDefault();
          void makeCover(pages, title);
          onClose();
        }}
        className="w-full max-w-md animate-rise rounded-2xl border border-ash bg-coal p-5"
      >
        <h2 className="font-display text-2xl uppercase leading-tight tracking-wide">{cover ? "Redo the cover" : "Make a cover"}</h2>
        <p className="mt-2 text-sm text-fog">
          One illustration for the whole manga, drawn from the cast’s design sheets in the story’s style, with the title lettered
          on it. It becomes the first page of the PDF.
        </p>
        <label className="mt-4 block text-xs uppercase tracking-wider text-fog">
          Title
          <input
            autoFocus
            value={title}
            maxLength={60}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Leave empty and the director names it"
            className="mt-1 w-full rounded-lg border border-ash bg-ink px-3 py-2 text-sm normal-case tracking-normal text-paper outline-none transition placeholder:text-fog/50 focus:border-fog"
          />
        </label>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-full px-4 py-2 text-sm text-fog transition hover:text-paper">
            Cancel
          </button>
          <button type="submit" className="rounded-full bg-seal px-4 py-2 text-sm font-semibold text-ink transition hover:brightness-110">
            Draw the cover · ~{custom ? GEMS.styled : GEMS.page} gems
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

/** The whole story in one place: every drawn page down one column, or every film in order. */
function StoryView({
  pages,
  mode,
  cover,
  onClose,
}: {
  pages: Project[];
  mode: "read" | "watch";
  cover?: Project["cover"];
  onClose: () => void;
}) {
  const [at, setAt] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const [stalled, setStalled] = useState(false);
  // One player for the whole story: when the film changes it is started by hand, which a
  // browser allows more readily than a new player starting itself.
  useEffect(() => {
    const player = video.current;
    if (mode !== "watch" || !player) return;
    setStalled(false);
    player.play().catch(() => setStalled(true));
  }, [at, mode]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const page = pages[Math.min(at, pages.length - 1)];

  // Drawn on the body, since the page header it is opened from does not span the screen.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === "read" ? "Read the story" : "Watch the story"}
      // No backdrop filter here: it would pin the close button to this scrolling box instead of the screen.
      className="fixed inset-0 z-50 overflow-y-auto bg-ink/95 p-4 sm:p-8"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="fixed right-4 top-4 z-10 rounded-full bg-coal p-2 text-paper transition hover:brightness-125"
      >
        <X className="size-5" />
      </button>
      {mode === "read" ? (
        <ol className="mx-auto flex max-w-2xl flex-col gap-6">
          {cover?.url && (
            <li>
              <p className="mb-2 text-xs uppercase tracking-[0.2em] text-fog">Cover · {cover.title}</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cover.url} alt={`Cover: ${cover.title}`} className="w-full rounded-md bg-paper" />
            </li>
          )}
          {pages.map((p) => (
            <li key={p.id}>
              <p className="mb-2 text-xs uppercase tracking-[0.2em] text-fog">
                Page {p.series?.page} · {p.script?.title}
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={drawnPage(p)} alt={`Page ${p.series?.page}: ${p.script?.logline ?? ""}`} className="w-full rounded-md bg-paper" />
            </li>
          ))}
        </ol>
      ) : (
        <div className="mx-auto flex min-h-full max-w-5xl flex-col justify-center gap-3">
          {/*
            Each page has its own film, and they play back to back in one player. The player is
            told to play the next film itself when one ends; if the browser will not start it
            unasked, a button does.
          */}
          <div className="relative">
            <video
              ref={video}
              src={filmOf(page)}
              autoPlay
              controls
              playsInline
              onPlay={() => setStalled(false)}
              onEnded={() => at < pages.length - 1 && setAt(at + 1)}
              className="max-h-[70dvh] w-full rounded-lg bg-black"
            />
            {stalled && (
              <button
                type="button"
                onClick={() => void video.current?.play()}
                className="absolute inset-0 m-auto flex h-fit w-fit items-center gap-2 rounded-full bg-seal px-5 py-3 font-semibold text-ink"
              >
                <Play className="size-4" fill="currentColor" /> Play page {page.series?.page}
              </button>
            )}
          </div>
          <div className="flex items-center justify-between gap-3 text-sm">
            <button
              type="button"
              aria-label="Previous page"
              disabled={at <= 0}
              onClick={() => setAt(at - 1)}
              className="rounded-full border border-ash p-2 transition enabled:hover:border-fog disabled:opacity-30"
            >
              <ChevronLeft className="size-4" />
            </button>
            <p className="min-w-0 truncate text-fog">
              <span className="text-paper">
                Film {at + 1} of {pages.length}
              </span>{" "}
              · Page {page.series?.page} · {page.script?.title}
            </p>
            <button
              type="button"
              aria-label="Next page"
              disabled={at >= pages.length - 1}
              onClick={() => setAt(at + 1)}
              className="rounded-full border border-ash p-2 transition enabled:hover:border-fog disabled:opacity-30"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
          {/* Every film of the story, so it is plain that all of them are here and which one is playing. */}
          <ol aria-label="Films of the story" className="flex justify-center gap-2 overflow-x-auto pb-1">
            {pages.map((p, index) => (
              <li key={p.id} className="w-28 shrink-0">
                <button
                  type="button"
                  aria-current={index === at ? "true" : undefined}
                  aria-label={`Play page ${p.series?.page}: ${p.script?.title ?? ""}`}
                  onClick={() => setAt(index)}
                  className={`block w-full text-left transition ${index === at ? "" : "opacity-60 hover:opacity-100"}`}
                >
                  <span
                    className={`relative block aspect-video overflow-hidden rounded outline-2 outline-offset-2 ${
                      index === at ? "outline-seal" : "outline-transparent"
                    } bg-coal`}
                  >
                    {posterOf(p) && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={posterOf(p)} alt="" className="size-full object-cover" loading="lazy" />
                    )}
                    {index < at && <span className="absolute inset-0 bg-ink/50" />}
                  </span>
                  <span className="mt-1 block truncate text-xs text-paper/90">
                    {index + 1}. {p.script?.title}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>,
    document.body,
  );
}
