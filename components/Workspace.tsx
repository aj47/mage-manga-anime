"use client";

import { ArrowUp, Download, RotateCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { animate, drawPage, resume, writeScript } from "@/lib/client/actions";
import { downloadUrl } from "@/lib/client/api";
import { currentVersion, patchProject } from "@/lib/client/store";
import { DEFAULT_FILM_OPTIONS } from "@/lib/film";
import { getStyle } from "@/lib/styles";
import type { Project } from "@/lib/types";
import { FilmScreen } from "./FilmScreen";
import { PageSheet } from "./PageSheet";

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "koma";

export function Workspace({ project }: { project: Project }) {
  const [instruction, setInstruction] = useState("");
  useEffect(() => resume(project.id), [project.id]);

  const { script } = project;
  const version = currentVersion(project);
  const page = version?.status === "ready" ? version : undefined;
  const drawing = version?.status === "pending";
  const previous = drawing ? [...project.versions].reverse().find((v) => v.status === "ready") : undefined;
  const film = version && project.films[version.id];
  const options = project.filmOptions ?? DEFAULT_FILM_OPTIONS;
  const name = slug(script?.title ?? "koma");
  const extension = page?.url?.match(/\.(png|jpe?g|webp)(\?|$)/i)?.[1] ?? "png";
  const firstDrawFailed = Boolean(project.error) && !version;

  const refine = () => {
    const text = instruction.trim();
    if (!text || !page) return;
    setInstruction("");
    void drawPage(project.id, text, text);
  };

  return (
    <main
      // The page column is sized from the viewport height so the sheet and its controls fit one screen.
      style={{ "--sheet": "clamp(20rem, calc((100dvh - 17rem) * 2 / 3), 32rem)" } as React.CSSProperties}
      className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-x-14 gap-y-7 px-5 pb-16 pt-2 sm:px-8 lg:grid-cols-[var(--sheet)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]"
    >
      <header className="lg:col-start-2">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-seal">
          {getStyle(project.style).label}
          {script && ` · ${script.panels.length} panels`}
        </p>
        <h1 className="mt-3 font-display text-4xl uppercase leading-none sm:text-6xl">
          {script?.title ?? <span className="text-ash">Untitled scene</span>}
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-fog">{script?.logline ?? project.idea}</p>
      </header>

      <section aria-label="Manga page" className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
        <PageSheet
          script={script}
          version={version}
          previousUrl={previous?.url}
          since={version?.createdAt ?? project.createdAt}
          error={firstDrawFailed ? project.error : undefined}
          onRetry={() => (script ? void drawPage(project.id, "First draft") : void writeScript(project.id))}
        />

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

        <form
          onSubmit={(event) => {
            event.preventDefault();
            refine();
          }}
          className="mt-4 flex items-center gap-2 rounded-full border border-ash bg-coal py-1.5 pl-5 pr-1.5 transition focus-within:border-fog"
        >
          <input
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            disabled={!page}
            maxLength={400}
            placeholder="Describe a change to the page"
            aria-label="Describe a change to the page"
            className="min-w-0 flex-1 bg-transparent py-1.5 outline-none placeholder:text-fog/60 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!page || !instruction.trim()}
            aria-label="Apply change"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-paper text-ink transition disabled:bg-ash disabled:text-fog"
          >
            <ArrowUp className="size-4" />
          </button>
        </form>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            disabled={!page}
            onClick={() => void drawPage(project.id, "Redraw")}
            className="flex items-center gap-2 rounded-full border border-ash px-4 py-2 text-sm transition enabled:hover:border-fog disabled:opacity-40"
          >
            <RotateCw className="size-4" />
            Redraw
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
        </div>

        {project.versions.length > 1 && (
          <ol aria-label="Versions" className="mt-5 flex gap-2.5 overflow-x-auto pb-1">
            {project.versions.map((v, index) => (
              <li key={v.id}>
                <button
                  type="button"
                  title={v.note}
                  aria-label={`Version ${index + 1}: ${v.note}`}
                  aria-current={v.id === version?.id}
                  onClick={() => patchProject(project.id, (p) => ({ ...p, currentVersionId: v.id }))}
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
      </section>

      <section aria-label="Anime film" className="lg:col-start-2">
        <div>
          <FilmScreen
            pageUrl={page?.url}
            film={film}
            options={options}
            fileName={`${name}-film.mp4`}
            onOptions={(next) => patchProject(project.id, (p) => ({ ...p, filmOptions: next }))}
            onAnimate={() => void animate(project.id, options)}
          />
        </div>

        {script && (
          <details className="group mt-8 border-t border-ash pt-4">
            <summary className="cursor-pointer list-none text-sm font-medium uppercase tracking-[0.2em] text-fog transition hover:text-paper">
              Script <span className="group-open:hidden">+</span>
              <span className="hidden group-open:inline">−</span>
            </summary>
            <ol className="mt-4 space-y-4">
              {script.panels.map((panel, index) => (
                <li key={index} className="grid grid-cols-[2rem_1fr] text-sm">
                  <span className="font-display text-xl text-ash">{index + 1}</span>
                  <div>
                    <p className="text-xs uppercase tracking-wider text-fog">{panel.shot}</p>
                    <p className="mt-1">{panel.description}</p>
                    {panel.dialogue.map((d, i) => (
                      <p key={i} className="mt-1 text-fog">
                        {d.speaker}: “{d.line}”
                      </p>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          </details>
        )}
      </section>
    </main>
  );
}
