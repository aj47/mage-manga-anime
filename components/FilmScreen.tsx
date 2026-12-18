"use client";

import { AlertTriangle, Check, Download, Play, RotateCw, SlidersHorizontal } from "lucide-react";
import { useRef, useState } from "react";
import { downloadUrl } from "@/lib/client/api";
import { FILM_MODELS, FORMATS, LANGUAGES, estimateFilm, filmModel, gems, type FilmOptions } from "@/lib/film";
import type { Film } from "@/lib/types";
import { Elapsed } from "./Elapsed";
import { ShotsReview } from "./ShotsReview";

interface Props {
  projectId: string;
  versionId?: string;
  /** The finished page this film is made from, if there is one yet. */
  pageUrl?: string;
  film?: Film;
  options: FilmOptions;
  /** How many shots the film will have: one per panel. */
  shots: number;
  fileName: string;
  onOptions: (options: FilmOptions) => void;
  /** Starts a film. With `review`, it pauses once the keyframes and shot plan exist. */
  onAnimate: (review: boolean) => void;
  onChoose: (take: number) => void;
}

/** The screen: an invitation to animate, the keyframes arriving, the shot review, then the film. */
export function FilmScreen({ projectId, versionId, pageUrl, film, options, shots, fileName, onOptions, onAnimate, onChoose }: Props) {
  const [showOptions, setShowOptions] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  // Autoplay only a film that finished while this screen was open, not one from an earlier visit.
  const [seen, setSeen] = useState(film?.status);
  const [fresh, setFresh] = useState(false);
  if (film?.status !== seen) {
    setSeen(film?.status);
    setFresh(seen === "pending" && film?.status === "ready");
  }

  if (film?.status === "review" && film.plan && versionId) {
    return <ShotsReview projectId={projectId} versionId={versionId} film={film} />;
  }

  const format = film?.options.format ?? options.format;
  const vertical = format === "9:16";
  const frames = film?.keyframes ?? [];
  const painted = frames.filter((frame) => frame.url);
  const take = film?.status === "ready" ? film.takes[film.chosen] : undefined;
  const ready = Boolean(take?.url);
  const pending = film?.status === "pending";
  const shape = vertical ? "mx-auto aspect-[9/16] max-h-[70dvh]" : "aspect-video w-full";
  const model = filmModel(options.model);
  // Frames already painted in this format are reused, so they are not charged again.
  const reusable = film?.options.format === options.format && painted.length === shots;
  const cost = estimateFilm(options, shots, reusable ? 0 : shots);
  const summary = [
    model.label,
    options.resolution,
    FORMATS.find((f) => f.id === options.format)!.label,
    LANGUAGES.find((l) => l.id === options.language)!.label,
    ...(options.takes === 2 ? ["2 takes"] : []),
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
          const next = filmModel(id);
          onOptions({ ...options, model: next.id, resolution: next.resolutions[0] });
        }}
      />
      <Choice
        label="Resolution"
        value={options.resolution}
        choices={model.resolutions.map((r) => ({ id: r, label: r }))}
        onChange={(id) => onOptions({ ...options, resolution: id })}
      />
      <Choice
        label="Takes"
        value={String(options.takes)}
        choices={[
          { id: "1", label: "One" },
          { id: "2", label: "Two, pick the better", hint: "Renders the film twice from the same shots" },
        ]}
        onChange={(id) => onOptions({ ...options, takes: id === "2" ? 2 : 1 })}
      />
      <p className="self-end text-sm text-fog">About {gems(cost)} gems with these settings.</p>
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
          key={take!.url}
          src={take!.url}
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
                  onClick={() => onAnimate(false)}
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
                  onClick={() => onAnimate(false)}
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
                    ? `One anime film, every panel a shot, with voices and sound. About ${gems(cost)} gems.`
                    : "The film is made from your finished page."}
                </p>
                {pageUrl && (
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      title="See each keyframe and how it will move, and change either, before the film is rendered"
                      onClick={() => onAnimate(true)}
                      className="rounded-full border border-ash px-4 py-2 text-sm transition hover:border-fog"
                    >
                      Review shots first
                    </button>
                    {optionsButton}
                  </div>
                )}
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

      {ready && film && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {film.takes.length > 1 && (
              <div role="radiogroup" aria-label="Take" className="flex rounded-full border border-ash p-0.5">
                {film.takes.map((each, index) => (
                  <button
                    key={each.requestId}
                    type="button"
                    role="radio"
                    aria-checked={film.chosen === index}
                    disabled={each.status !== "ready"}
                    onClick={() => onChoose(index)}
                    className={`rounded-full px-3.5 py-1.5 text-sm transition disabled:opacity-40 ${film.chosen === index ? "bg-paper text-ink" : "text-fog hover:text-paper"}`}
                  >
                    Take {index + 1}
                  </button>
                ))}
              </div>
            )}
            <a
              href={downloadUrl(take!.url!, fileName)}
              download={fileName}
              className="flex items-center gap-2 rounded-full bg-paper px-4 py-2 text-sm font-medium text-ink transition hover:bg-white"
            >
              <Download className="size-4" />
              Download film
            </a>
            <button
              type="button"
              title="Render again from the same frames and shots"
              onClick={() => onAnimate(false)}
              className="flex items-center gap-2 rounded-full border border-ash px-4 py-2 text-sm transition hover:border-fog"
            >
              <RotateCw className="size-4" />
              Retake
            </button>
            <button
              type="button"
              title="Change a frame or how a shot moves, then render again"
              onClick={() => onAnimate(true)}
              className="rounded-full border border-ash px-4 py-2 text-sm transition hover:border-fog"
            >
              Edit shots
            </button>
            {optionsButton}
          </div>
          {showOptions && <div className="mt-3 animate-rise rounded-xl border border-ash bg-coal p-4">{optionsPanel}</div>}
          <Checked film={film} />
        </>
      )}
    </div>
  );
}

/** What the automatic check found in the take on screen. */
function Checked({ film }: { film: Film }) {
  const check = film.takes[film.chosen]?.check;
  if (!check) return null;
  if (check.status === "checking") {
    return <p className="mt-4 text-sm text-fog">Checking the film for dropped lines and mistakes</p>;
  }
  const problems = check.missing.length + check.issues.length;
  if (!problems) {
    return (
      <p className="mt-4 flex items-center gap-2 text-sm text-fog">
        <Check className="size-4" />
        Checked: every line is spoken and no mistakes were spotted.
      </p>
    );
  }
  return (
    <div className="mt-4 rounded-xl border border-seal/40 bg-seal/10 p-3.5 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <AlertTriangle className="size-4 text-seal" />
        The check found {problems === 1 ? "something" : `${problems} things`} worth a look
      </p>
      <ul className="mt-2 space-y-1 text-paper/90">
        {check.missing.map((line) => (
          <li key={line}>Not heard: “{line}”</li>
        ))}
        {check.issues.map((issue, index) => (
          <li key={index}>
            Shot {issue.shot}: {issue.problem}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-fog">Retake renders it again as is. Edit shots lets you fix the direction first.</p>
    </div>
  );
}

function Progress({ film, painted }: { film: Film; painted: number }) {
  const total = film.keyframes.length;
  const painting = !total || painted < total;
  const rendering = film.takes.length > 0;
  return (
    <>
      <p className="flex items-center justify-center gap-2.5 text-sm uppercase tracking-[0.2em] text-seal">
        <span className="size-2 animate-pulse rounded-full bg-seal" />
        In production · <Elapsed since={film.createdAt} />
      </p>
      <p className="mt-3 font-display text-3xl uppercase sm:text-4xl">
        {rendering
          ? `Animating ${film.seconds} seconds${film.takes.length > 1 ? `, ${film.takes.length} takes` : ""}`
          : painting
            ? `Painting keyframes${total ? ` ${painted}/${total}` : ""}`
            : "Planning the shots"}
      </p>
      <p className="mx-auto mt-3 max-w-sm text-sm text-paper/80">
        {rendering
          ? "The long step, about five minutes at 1080p. You can leave this tab; the title changes when it is ready."
          : painting
            ? "Each panel is redrawn as a clean anime frame for the animators."
            : "The director studies your page and every frame, and plans how each shot moves."}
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
