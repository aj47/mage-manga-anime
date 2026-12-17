"use client";

import { Download, Play, RotateCw, SlidersHorizontal } from "lucide-react";
import { useRef, useState } from "react";
import { downloadUrl } from "@/lib/client/api";
import { FILM_MODELS, FORMATS, LANGUAGES, type FilmOptions } from "@/lib/film";
import type { Film } from "@/lib/types";
import { Elapsed } from "./Elapsed";

interface Props {
  /** The finished page this film is made from, if there is one yet. */
  pageUrl?: string;
  film?: Film;
  options: FilmOptions;
  fileName: string;
  onOptions: (options: FilmOptions) => void;
  onAnimate: () => void;
}

/** The screen: an invitation to animate, then the keyframes arriving, then the film itself. */
export function FilmScreen({ pageUrl, film, options, fileName, onOptions, onAnimate }: Props) {
  const [showOptions, setShowOptions] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  // Autoplay only a film that finished while this screen was open, not one from an earlier visit.
  const [seen, setSeen] = useState(film?.status);
  const [fresh, setFresh] = useState(false);
  if (film?.status !== seen) {
    setSeen(film?.status);
    setFresh(seen === "pending" && film?.status === "ready");
  }

  const format = film?.options.format ?? options.format;
  const vertical = format === "9:16";
  const frames = film?.keyframes ?? [];
  const painted = frames.filter((frame) => frame.url);
  const ready = film?.status === "ready" && film.url;
  const pending = film?.status === "pending";
  const shape = vertical ? "mx-auto aspect-[9/16] max-h-[70dvh]" : "aspect-video w-full";
  const model = FILM_MODELS.find((m) => m.id === options.model)!;
  const summary = [
    model.label,
    options.resolution,
    FORMATS.find((f) => f.id === options.format)!.label,
    LANGUAGES.find((l) => l.id === options.language)!.label,
  ].join(" · ");

  const optionsPanel = (
    <div className="grid gap-4 text-left sm:grid-cols-2">
      <Choice
        label="Format"
        value={options.format}
        choices={FORMATS.map((f) => ({ id: f.id, label: `${f.label} ${f.hint}` }))}
        onChange={(id) => onOptions({ ...options, format: id as FilmOptions["format"] })}
      />
      <Choice
        label="Voices"
        value={options.language}
        choices={LANGUAGES.map((l) => ({ id: l.id, label: l.label }))}
        onChange={(id) => onOptions({ ...options, language: id as FilmOptions["language"] })}
      />
      <Choice
        label="Model"
        value={options.model}
        choices={FILM_MODELS.map((m) => ({ id: m.id, label: m.label, hint: m.hint }))}
        onChange={(id) => {
          const next = FILM_MODELS.find((m) => m.id === id)!;
          onOptions({ ...options, model: next.id, resolution: next.resolutions[0] });
        }}
      />
      <Choice
        label="Resolution"
        value={options.resolution}
        choices={model.resolutions.map((r) => ({ id: r, label: r }))}
        onChange={(id) => onOptions({ ...options, resolution: id })}
      />
    </div>
  );
  const optionsButton = (
    <button
      type="button"
      aria-expanded={showOptions}
      onClick={() => setShowOptions(!showOptions)}
      className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm transition hover:border-fog ${showOptions ? "border-fog" : "border-ash"}`}
    >
      <SlidersHorizontal className="size-4" />
      <span className="text-fog">{summary}</span>
    </button>
  );

  return (
    <div>
      {ready ? (
        <video
          ref={video}
          key={film.url}
          src={film.url}
          controls
          playsInline
          loop
          autoPlay={fresh}
          className={`${shape} rounded-lg bg-black shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)]`}
        />
      ) : (
        <div className={`${shape} relative grid place-items-center overflow-hidden rounded-lg border border-ash bg-coal`}>
          {/* While frames are painted, the newest one fills the screen. */}
          {painted.length > 0 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={painted.at(-1)!.url}
              src={painted.at(-1)!.url}
              alt=""
              className="absolute inset-0 size-full animate-rise object-cover opacity-45"
            />
          ) : (
            pageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={pageUrl} alt="" className="absolute inset-0 size-full scale-110 object-cover opacity-25 blur-xl" />
            )
          )}
          {showOptions && !pending && (
            <div className="absolute inset-0 z-10 grid animate-rise place-items-center overflow-y-auto bg-coal p-6">
              <div className="w-full max-w-xl">
                {optionsPanel}
                <button
                  type="button"
                  onClick={() => setShowOptions(false)}
                  className="mt-6 rounded-full bg-paper px-5 py-2 text-sm font-medium text-ink"
                >
                  Done
                </button>
              </div>
            </div>
          )}
          <div className="relative px-6 text-center">
            {pending ? (
              <Progress film={film} painted={painted.length} />
            ) : film?.status === "failed" ? (
              <>
                <p className="font-display text-3xl uppercase">No film this time</p>
                <p className="mx-auto mt-2 max-w-sm text-sm text-fog">{film.error}</p>
                <button
                  type="button"
                  onClick={onAnimate}
                  className="mx-auto mt-5 flex items-center gap-2 rounded-full bg-seal px-5 py-2.5 text-sm font-medium text-white"
                >
                  <RotateCw className="size-4" />
                  Try again
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onAnimate}
                  disabled={!pageUrl}
                  className="mx-auto flex items-center gap-3 rounded-full bg-seal py-3 pl-4 pr-6 text-lg font-medium text-white transition enabled:hover:scale-[1.03] enabled:hover:brightness-110 disabled:bg-ash disabled:text-fog"
                >
                  <span className="grid size-9 place-items-center rounded-full bg-white/20">
                    <Play className="size-4 fill-current" />
                  </span>
                  Animate this page
                </button>
                <p className="mx-auto mt-4 max-w-xs text-sm text-fog">
                  {pageUrl
                    ? "One anime film, every panel a shot, with voices and sound."
                    : "The film is made from your finished page."}
                </p>
                {pageUrl && <div className="mt-5 flex justify-center">{optionsButton}</div>}
              </>
            )}
          </div>
        </div>
      )}

      {frames.length > 0 && (
        <ol aria-label="Keyframes" className="mt-3 flex gap-2">
          {frames.map((frame, index) => (
            <li key={frame.requestId} className="min-w-0 flex-1">
              <button
                type="button"
                disabled={!ready}
                title={ready ? `Jump to shot ${index + 1}` : `Keyframe ${index + 1}`}
                onClick={() => {
                  if (!video.current || !film) return;
                  video.current.currentTime = (index * film.seconds) / frames.length;
                  void video.current.play();
                }}
                className={`relative block w-full overflow-hidden rounded bg-coal ${vertical ? "aspect-[9/16]" : "aspect-video"} ${ready ? "transition hover:brightness-125" : ""}`}
              >
                {frame.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={frame.url} alt={`Keyframe ${index + 1}`} className="size-full animate-rise object-cover" />
                ) : (
                  <span className="inking absolute inset-0 opacity-20" />
                )}
              </button>
            </li>
          ))}
        </ol>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {ready && (
          <>
            <a
              href={downloadUrl(film.url!, fileName)}
              download={fileName}
              className="flex items-center gap-2 rounded-full bg-paper px-4 py-2 text-sm font-medium text-ink transition hover:bg-white"
            >
              <Download className="size-4" />
              Download film
            </a>
            <button
              type="button"
              onClick={onAnimate}
              className="flex items-center gap-2 rounded-full border border-ash px-4 py-2 text-sm transition hover:border-fog"
            >
              <RotateCw className="size-4" />
              Animate again
            </button>
          </>
        )}
        {ready && optionsButton}
      </div>
      {ready && showOptions && <div className="mt-3 animate-rise rounded-xl border border-ash bg-coal p-4">{optionsPanel}</div>}

    </div>
  );
}

function Progress({ film, painted }: { film: Film; painted: number }) {
  const total = film.keyframes.length;
  const painting = !total || painted < total;
  return (
    <>
      <p className="flex items-center justify-center gap-2.5 text-sm uppercase tracking-[0.2em] text-seal">
        <span className="size-2 animate-pulse rounded-full bg-seal" />
        In production · <Elapsed since={film.createdAt} />
      </p>
      <p className="mt-3 font-display text-3xl uppercase sm:text-4xl">
        {film.requestId
          ? `Animating ${film.seconds} seconds`
          : painting
            ? `Painting keyframes${total ? ` ${painted}/${total}` : ""}`
            : "Writing the shot list"}
      </p>
      <p className="mx-auto mt-3 max-w-sm text-sm text-paper/80">
        {film.requestId
          ? "Step 3 of 3. This is the long one, about five minutes at 1080p. You can leave this tab; reloading picks it back up."
          : painting
            ? "Step 1 of 3. Each panel is redrawn as a clean anime frame for the animators."
            : "Step 2 of 3. The director reads your page and plans every shot."}
      </p>
    </>
  );
}

interface ChoiceProps {
  label: string;
  value: string;
  choices: { id: string; label: string; hint?: string }[];
  onChange: (id: string) => void;
}

function Choice({ label, value, choices, onChange }: ChoiceProps) {
  return (
    <fieldset>
      <legend className="text-xs font-medium uppercase tracking-[0.2em] text-fog">{label}</legend>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {choices.map((choice) => (
          <button
            key={choice.id}
            type="button"
            role="radio"
            aria-checked={value === choice.id}
            title={choice.hint}
            onClick={() => onChange(choice.id)}
            className={`rounded-full px-3 py-1.5 text-sm transition ${
              value === choice.id ? "bg-paper text-ink" : "border border-ash text-fog hover:text-paper"
            }`}
          >
            {choice.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
