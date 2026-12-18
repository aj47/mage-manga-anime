"use client";

import { BookOpen, ChevronLeft, ChevronRight, Play, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  animateStory,
  approveStoryboard,
  pageFilmCost,
  pagesToAnimate,
  pagesWaiting,
  renderWaiting,
  storyFilmCost,
  STORY_PAGES_AT_ONCE,
  waitingFilmCost,
} from "@/lib/client/actions";
import { ask } from "@/lib/client/confirm";
import { currentVersion, openProject } from "@/lib/client/store";
import { Elapsed } from "./Elapsed";
import { DEFAULT_FILM_OPTIONS, draftOptions, filmModel, FORMATS, GEMS, gems, isDraft, LANGUAGES } from "@/lib/film";
import type { Project } from "@/lib/types";

const drawnPage = (project: Project) => [...project.versions].reverse().find((v) => v.url)?.url;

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

/**
 * A story's pages side by side: where each one stands, a way to step to any of them, and
 * the whole story read as a manga or watched as its films played back to back. `beats` are
 * the pages a planned story still has to write.
 */
export function StoryStrip({ pages, current, beats = [] }: { pages: Project[]; current: string; beats?: string[] }) {
  const [view, setView] = useState<"read" | "watch" | null>(null);
  const total = Math.max(pages.length, beats.length);
  const drawn = pages.filter(drawnPage);
  const films = pages.filter(filmOf);
  // Pages waiting on their storyboard can be drawn together once the cast is settled.
  const waiting = pages.filter((p) => p.review && p.script && !p.versions.length);
  const designing = pages.some((p) => p.sheets?.some((sheet) => sheet?.status === "pending"));
  // The whole story is animated with the options chosen on the page that is open.
  const options = pages.find((p) => p.id === current)?.filmOptions ?? DEFAULT_FILM_OPTIONS;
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
  const drafts = isDraft(options) ? [] : pagesToAnimate(pages, true);
  const animateAll = async (draft: boolean) => {
    const list = draft ? drafts : final;
    const used = draft ? draftOptions(options) : options;
    const count = `${list.length} page${list.length === 1 ? "" : "s"}`;
    // Measured on single films: about a minute of keyframes and shot planning, then about five
    // minutes to render 15 seconds at 1080p, or about two for a 480p draft.
    const [low, high] = draft ? [3, 5] : [5, 9];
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
    <nav aria-label="Pages of this story" className="mt-3">
      <ol className="flex gap-2 overflow-x-auto pb-1">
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
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        {drawn.length > 1 && (
          <button
            type="button"
            onClick={() => setView("read")}
            className="flex items-center gap-1.5 rounded-full border border-ash px-3 py-1.5 transition hover:border-fog"
          >
            <BookOpen className="size-3.5" /> Read the story
          </button>
        )}
        {films.length > 1 && (
          <button
            type="button"
            onClick={() => setView("watch")}
            className="flex items-center gap-1.5 rounded-full border border-ash px-3 py-1.5 transition hover:border-fog"
          >
            <Play className="size-3.5" /> Watch the story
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
                      Each is rendered as planned, at the same time, about 5 minutes at 1080p. To change a shot first, open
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
        {waiting.length > 1 && (
          <button
            type="button"
            disabled={designing}
            title="Draws every page that is still a storyboard, from the cast and panels as they stand"
            onClick={() => waiting.forEach((p) => void approveStoryboard(p.id))}
            className="rounded-full border border-ash px-3 py-1.5 transition enabled:hover:border-fog disabled:opacity-40"
          >
            Draw all {waiting.length} storyboards · about {(waiting.length * GEMS.page).toLocaleString("en-US")} gems
          </button>
        )}
      </div>
      {view && <StoryView pages={view === "read" ? drawn : films} mode={view} onClose={() => setView(null)} />}
    </nav>
  );
}

/** The whole story in one place: every drawn page down one column, or every film in order. */
function StoryView({ pages, mode, onClose }: { pages: Project[]; mode: "read" | "watch"; onClose: () => void }) {
  const [at, setAt] = useState(0);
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
          {/* Each page has its own film. They play back to back, and the next starts when one ends. */}
          <video
            key={page.id}
            src={filmOf(page)}
            autoPlay
            controls
            playsInline
            onEnded={() => at < pages.length - 1 && setAt(at + 1)}
            className="max-h-[78dvh] w-full rounded-lg bg-black"
          />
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
                Page {page.series?.page} of {pages.at(-1)?.series?.page}
              </span>{" "}
              · {page.script?.title}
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
        </div>
      )}
    </div>,
    document.body,
  );
}
