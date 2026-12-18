"use client";

import { AlertTriangle, Download, Play, RotateCw, SlidersHorizontal, Wrench } from "lucide-react";
import { useState } from "react";
import { Animatic } from "./Animatic";
import { rateTake, retryFilm, restoreFilm } from "@/lib/client/actions";
import type { usePlayback } from "./Playback";
import { downloadUrl } from "@/lib/client/api";
import { usePlayerControls, useSubtitleChoice, useSubtitles } from "@/lib/client/subtitles";
import type { Cue } from "@/lib/subtitles";
import { BurnButton, SubtitleLine, SubtitleToggle } from "./Subtitles";
import {
  FILM_MODELS,
  FORMATS,
  LANGUAGES,
  GEMS,
  filmSeconds,
  estimateFilm,
  filmModel,
  gems,
  draftOptions,
  isDraft,
  type FilmOptions,
} from "@/lib/film";
import type { Film, Script } from "@/lib/types";
import { Elapsed } from "./Elapsed";
import { ShotsReview } from "./ShotsReview";

interface Props {
  edit?: string;
  script?: Script;
  playback: ReturnType<typeof usePlayback>;
  needed: number;
  warning?: string;
  projectId: string;
  versionId?: string;
  /** The finished page this film is made from, if there is one yet. */
  pageUrl?: string;
  film?: Film;
  options: FilmOptions;
  /** How many shots the film will have: one per panel. */
  shots: number;
  fileName: string;
  /** The chosen take's spoken lines and when each is on screen. */
  cues?: Cue[];
  onOptions: (options: FilmOptions) => void;
  /**
   * Starts a film. With `review`, it pauses once the keyframes and shot plan exist. With
   * `draft`, it renders on the cheap tier. `flags` and `focus` open the review on a problem.
   */
  onAnimate: (review: boolean, extra?: { draft?: boolean; flags?: Film["flags"]; focus?: number }) => void;
  onChoose: (take: number) => void;
  /** A saved example: everything can be explored, nothing can be generated. */
  locked?: boolean;
  onRemix?: () => void;
}

/** The screen: an invitation to animate, the keyframes arriving, the shot review, then the film. */
export function FilmScreen({
  script,
  edit,
  playback,
  needed,
  warning,
  projectId,
  versionId,
  pageUrl,
  film,
  options,
  shots,
  fileName,
  cues,
  onOptions,
  onAnimate,
  onChoose,
  locked,
  onRemix,
}: Props) {
  const [showOptions, setShowOptions] = useState(false);
  const [previewing, setPreviewing] = useState(0);
  const { video, seek, active } = playback;
  const [unavailable, setUnavailable] = useState<string>();
  // Subtitles start on for a film voiced in another language, until the user chooses.
  const [subtitled, setSubtitled] = useSubtitleChoice(!!film && film.options.language !== "en");
  const playing = film?.status === "review" ? undefined : film?.takes[film.chosen]?.url;
  const line = useSubtitles(video, cues, subtitled, playing, setSubtitled);
  const controls = usePlayerControls(video, playing);
  if (film?.status === "review" && film.plan && versionId) {
    return (
      <ShotsReview
        script={script}
        projectId={projectId}
        versionId={versionId}
        film={film}
        warning={warning}
        locked={locked}
        onRemix={onRemix}
      />
    );
  }

  const format = film?.options.format ?? options.format;
  const vertical = format === "9:16";
  const frames = film?.keyframes ?? [];
  const painted = frames.filter((frame) => frame.url);
  const take = film?.takes[film.chosen];
  const ready = Boolean(take?.url);
  const pending = film?.status === "pending";
  const shape = vertical ? "mx-auto aspect-[9/16] max-h-[70dvh]" : "aspect-video w-full";
  const model = filmModel(options.model);
  const cost = estimateFilm(options, shots, needed);
  // A draft is offered unless the chosen settings already are the draft tier.
  const draftCost = isDraft(options) ? 0 : estimateFilm(draftOptions(options), shots, needed);
  const showingDraft = !!film && isDraft(film.options) && !isDraft(options);
  const rendering = pending && !!film?.takes.length && !!film.plan && frames.every((frame) => frame.url);
  const retryCost = film
    ? film.keyframes.filter((k) => k.failed).length * GEMS.keyframe +
      film.takes.filter((t) => t.status === "failed").length * estimateFilm({ ...film.options, takes: 1 }, shots, 0)
    : 0;
  const previous = film?.history ?? [];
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
      <Choice
        label="If the director flags a shot"
        value={options.pause ? "pause" : "render"}
        choices={[
          { id: "render", label: "Render anyway", hint: "The flags are kept with the shots and can be read afterwards" },
          { id: "pause", label: "Pause for me", hint: "Stops on the still preview before the render is paid for" },
        ]}
        onChange={(id) => onOptions({ ...options, pause: id === "pause" })}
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
    <div className="film-result min-w-0">
      {ready && take?.url && film ? (
        <>
          <div className={"film-frame relative overflow-hidden rounded-lg bg-black shadow-xl " + shape}>
            <video
              ref={video}
              key={take.url}
              src={take.url}
              controls={controls}
              playsInline
              preload="metadata"
              onError={() => setUnavailable(take.url)}
              className="size-full object-contain"
            />
            <SubtitleLine text={unavailable === take.url ? undefined : line} raised={controls} />
          </div>
          {unavailable === take.url && (
            <p role="alert" className="text-orange-300">
              This film could not load. Results may expire after 30 days.
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-fog">
            <span>
              {showingDraft && <b className="font-medium text-seal">Draft · </b>}
              {filmModel(film.options.model).label} · {film.options.resolution} · {film.seconds}s
            </span>
            <span className="flex items-center gap-3">
              {!take.starts || take.approximate ? "Approximate timing" : "Matched cuts"} · Panel {active + 1}
              {!!cues?.length && <SubtitleToggle on={subtitled} onChange={setSubtitled} />}
            </span>
          </div>
          {showingDraft && (
            <p className="mt-2 text-sm text-fog">
              A draft shows the staging, the order of the cuts and the dialogue. The final is a separate render from
              the same shots and will differ in detail.
            </p>
          )}
        </>
      ) : rendering && film?.plan ? (
        <>
          <Animatic
            frames={frames.map((frame) => frame.url)}
            plan={film.plan}
            seconds={film.seconds}
            vertical={vertical}
            onShot={setPreviewing}
          >
            <p className="flex flex-wrap items-center gap-x-2.5 text-xs uppercase tracking-[0.2em] text-seal sm:text-sm">
              <span className="size-2 animate-pulse rounded-full bg-seal" />
              {isDraft(film.options) ? "Rendering a draft" : "Animating"} · {film.seconds}s
              {film.takes.length > 1 ? ` · ${film.takes.length} takes` : ""} · <Elapsed since={film.createdAt} />
            </p>
          </Animatic>
          <p className="mt-2 text-sm text-fog">
            These are the shots as planned, held as stills while the film renders
            {isDraft(film.options) ? ", usually a minute or two" : ", about five minutes at 1080p"}. You can leave this
            tab; the title changes when it is ready.
            {!!film.plan?.concerns?.length &&
              ` The director flagged ${film.plan.concerns.length} shot${film.plan.concerns.length === 1 ? "" : "s"} before rendering; they are listed under Edit shots.`}
          </p>
        </>
      ) : pending ? (
        <div className="relative grid min-h-56 place-items-center overflow-hidden rounded-xl border border-ash bg-coal p-6 text-center sm:aspect-video">
          {painted.length > 0 && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={painted.at(-1)?.url} className="absolute inset-0 size-full object-cover opacity-30" alt="" />
          )}
          <div className="relative">
            <Progress film={film!} painted={painted.length} />
          </div>
        </div>
      ) : film && versionId ? (
        <div className="rounded-2xl border border-ash bg-coal p-6">
          <p className="eyebrow">{film.status === "paused" ? "Interrupted" : "Needs attention"}</p>
          <p role="alert" className="my-3 text-sm">
            {film.error}
          </p>
          {film.keyframes.length > 0 && (
            <button
              className="rounded-full bg-paper px-4 py-2 text-sm text-ink"
              onClick={() => retryFilm(projectId, versionId)}
            >
              {retryCost ? "Retry failed jobs · ~" + gems(retryCost) + " gems" : "Resume original jobs"}
            </button>
          )}
          <button className="ml-3 text-sm underline" onClick={() => restoreFilm(projectId, versionId)}>
            {previous.length ? "Return to saved film" : "Discard draft"}
          </button>
        </div>
      ) : (
        // Before there is a film, this is a bar, not a screen: the cast and storyboard under it
        // are what the user is working on, and a film-sized empty frame would push them away.
        <div className="relative overflow-hidden rounded-xl border border-ash bg-coal p-4">
          {pageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={pageUrl} alt="" className="absolute inset-0 size-full object-cover opacity-15 blur-[4px]" />
          )}
          <div className="relative flex flex-wrap items-center gap-x-4 gap-y-3">
            <button
              onClick={() => onAnimate(false)}
              disabled={!pageUrl}
              className="flex shrink-0 items-center gap-2 rounded-full bg-seal px-5 py-2.5 font-semibold text-ink transition hover:brightness-110 disabled:bg-ash disabled:text-fog"
            >
              <Play size={18} fill="currentColor" /> Animate this page
            </button>
            <p className="min-w-0 flex-1 basis-52 text-sm text-paper/85">
              {pageUrl
                ? filmSeconds(shots, options.model) + "s with sound · ~" + gems(cost) + " gems · usually 5–9 min"
                : "Your finished page will become the film."}
            </p>
            {pageUrl && (
              <div className="flex w-full flex-wrap items-center gap-2">
                {draftCost > 0 && (
                  <button
                    onClick={() => onAnimate(false, { draft: true })}
                    title="Cherry 2 at 480p. Check the staging, the cuts and the dialogue before paying for the final."
                    className="rounded-full border border-fog/50 px-3.5 py-1.5 text-sm hover:border-paper"
                  >
                    Draft first · ~{gems(draftCost)} gems
                  </button>
                )}
                <button
                  onClick={() => onAnimate(true)}
                  className="rounded-full border border-fog/50 px-3.5 py-1.5 text-sm hover:border-paper"
                >
                  Review shots first · {needed * GEMS.keyframe} gems
                </button>
                {optionsButton}
              </div>
            )}
          </div>
        </div>
      )}

      {frames.length > 0 && (
        <ol className="mt-3 flex gap-2" aria-label="Keyframes">
          {frames.map((frame, i) => (
            <li key={i} className="min-w-0 flex-1">
              <button
                disabled={!frame.url}
                onClick={() => (ready ? seek(i) : window.open(frame.url, "_blank", "noopener,noreferrer"))}
                aria-label={(ready ? "Jump to shot " : "Inspect frame ") + (i + 1)}
                aria-pressed={ready && active === i}
                className={
                  "relative block w-full overflow-hidden rounded bg-coal " +
                  (vertical ? "aspect-[9/16]" : "aspect-video") +
                  ((ready && active === i) || (rendering && previewing === i)
                    ? " outline-2 outline-offset-1 outline-seal"
                    : "")
                }
              >
                {frame.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={frame.url} alt="" className="size-full object-cover" />
                ) : (
                  <span className={frame.error ? "text-xs text-orange-300" : "inking absolute inset-0 opacity-20"}>
                    {frame.error && "Retry"}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ol>
      )}

      {ready && film && versionId && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            {film.takes.length > 1 &&
              film.takes.map((other, i) =>
                other.url ? (
                  <button
                    key={i}
                    aria-pressed={film.chosen === i}
                    onClick={() => onChoose(i)}
                    className="rounded-full border border-ash px-3 py-2 aria-pressed:bg-paper aria-pressed:text-ink"
                  >
                    Take {i + 1}
                  </button>
                ) : (
                  <button key={i} disabled={pending} onClick={() => retryFilm(projectId, versionId, i)} className="text-fog">
                    Take {i + 1} ·{" "}
                    {other.status === "pending"
                      ? "Rendering…"
                      : other.status === "paused"
                        ? "Resume"
                        : "Retry ~" + gems(retryCost) + " gems"}
                  </button>
                ),
              )}
            <button
              aria-pressed={!!take?.kept}
              onClick={() => rateTake(projectId, versionId, film.chosen, { kept: !take?.kept })}
              className="rounded-full border border-ash px-4 py-2 aria-pressed:border-seal aria-pressed:text-seal"
            >
              {take?.kept ? "★ Kept" : "☆ Keep"}
            </button>
            <a
              download={fileName}
              href={downloadUrl(take!.url!, fileName)}
              className="flex items-center gap-2 rounded-full bg-paper px-4 py-2 font-medium text-ink"
            >
              <Download size={16} /> Download film
            </a>
            {!!cues?.length && (
              <BurnButton
                key={take!.url}
                url={downloadUrl(take!.url!, fileName)}
                cues={cues}
                name={fileName.replace(/(\.\w+)?$/, "-subtitled.mp4")}
                className="flex items-center gap-2 rounded-full border border-ash px-4 py-2 hover:border-fog disabled:text-fog"
              />
            )}
            {!pending && locked && (
              <button onClick={() => onAnimate(true)} className="rounded-full border border-ash px-4 py-2 hover:border-fog">
                Open the shot plan
              </button>
            )}
            {!pending && !locked && (
              <>
                <button
                  onClick={() => onAnimate(false)}
                  className={
                    "flex items-center gap-2 rounded-full px-4 py-2 " +
                    (showingDraft ? "bg-seal font-medium text-ink hover:brightness-110" : "border border-ash hover:border-fog")
                  }
                >
                  {showingDraft ? <Play size={15} fill="currentColor" /> : <RotateCw size={15} />}
                  {showingDraft ? "Render the final" : "Retake"} · ~{gems(cost)} gems
                </button>
                {draftCost > 0 && (
                  <button
                    onClick={() => onAnimate(false, { draft: true })}
                    title="Cherry 2 at 480p. Check the staging, the cuts and the dialogue before paying for the final."
                    className="rounded-full border border-ash px-4 py-2 hover:border-fog"
                  >
                    {showingDraft ? "Another draft" : "Draft"} · ~{gems(draftCost)} gems
                  </button>
                )}
                <button
                  onClick={() => onAnimate(true)}
                  className="rounded-full border border-ash px-4 py-2 hover:border-fog"
                >
                  Edit shots{needed ? " · " + needed * GEMS.keyframe + " gems" : ""}
                </button>
                {optionsButton}
              </>
            )}
          </div>
          {edit && (
            <div className="mt-4 rounded-xl border border-ash p-3 text-sm">
              <p className="text-fog">Did this change make it into the film?</p>
              <p className="my-2">{edit}</p>
              {[true, false].map((value) => (
                <button
                  key={String(value)}
                  aria-pressed={take?.editConfirmed === value}
                  onClick={() =>
                    rateTake(projectId, versionId, film.chosen, {
                      editConfirmed: take?.editConfirmed === value ? undefined : value,
                    })
                  }
                  className="mr-2 rounded-full border border-ash px-3 py-1 aria-pressed:bg-paper aria-pressed:text-ink"
                >
                  {value ? "Yes" : "No"}
                </button>
              ))}
            </div>
          )}
          <Checked
            film={film}
            seek={seek}
            onFix={pending ? undefined : (flags, focus) => onAnimate(true, { flags, focus })}
          />
        </>
      )}
      {showOptions && !pending && !locked && <div className="mt-3 rounded-xl border border-ash bg-coal p-4">{optionsPanel}</div>}
      {!!previous.length && versionId && (
        <details className="mt-4 text-sm" open={!ready}>
          <summary className="text-fog">Saved renders · {previous.length}</summary>
          {previous.map((old, i) => {
            const url = old.takes[old.chosen]?.url;
            return (
              url && (
                <div key={url} className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-ash p-3">
                  <video
                    controls
                    playsInline
                    src={url}
                    preload="metadata"
                    className="max-h-40 w-56 rounded bg-black"
                  />
                  <span>
                    {filmModel(old.options.model).label} · {old.options.resolution}
                  </span>
                  <a href={downloadUrl(url, fileName)} download={fileName} className="underline">
                    Download
                  </a>
                  <button
                    disabled={pending}
                    onClick={() => restoreFilm(projectId, versionId, i)}
                    className="underline disabled:opacity-50"
                  >
                    Select render
                  </button>
                </div>
              )
            );
          })}
        </details>
      )}
    </div>
  );
}

function Checked({
  film,
  seek,
  onFix,
}: {
  film: Film;
  seek: (i: number) => void;
  /** Opens the shot review on a flagged shot, carrying every flag with it. */
  onFix?: (flags: { shot: number; problem: string }[], focus: number) => void;
}) {
  const check = film.takes[film.chosen]?.check;
  if (!check || check.status === "checking")
    return <p className="mt-4 text-sm text-fog">Matching cuts and checking this take…</p>;
  const items = [...check.issues, ...(check.suspectLines ?? [])];
  const label = (state?: string) =>
    state === "complete" ? "checked" : state === "partial" ? "partial" : state === "failed" ? "check failed" : "unavailable";
  return (
    <aside className="mt-4 rounded-xl border border-ash p-3 text-sm">
      <p className="text-fog">
        Sampled frames · {label(check.visual)}　 Dialogue · {label(check.dialogue)}
      </p>
      {items.map((item, i) => (
        <div key={i} className="mt-2 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <button className="flex min-w-0 flex-1 basis-56 items-start gap-2 text-left text-orange-300" onClick={() => seek(item.shot - 1)}>
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>
              Replay shot {item.shot} · {item.problem}
            </span>
          </button>
          {onFix && (
            <button
              onClick={() => onFix(items, item.shot - 1)}
              title="Opens this shot's plan with the problem beside it. Editing is free; only the render costs gems."
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-ash px-3 py-1 text-xs hover:border-fog"
            >
              <Wrench size={13} /> Fix shot {item.shot}
            </button>
          )}
        </div>
      ))}
      {!!check.suspectLines?.length && check.heard && (
        <p className="mt-2 text-xs text-fog">Heard · “{check.heard}”</p>
      )}
      {!check.suspectLines && check.missing.map((line, i) => <p key={i}>Not heard · {line}</p>)}
      {!items.length && check.visual === "complete" && check.dialogue === "complete" && (
        <p className="mt-1">No issues flagged in these samples. Listen for voice and sync.</p>
      )}
      {check.dialogue === "partial" && (
        <p className="mt-1 text-xs text-fog">Wording compared in order. Timing or speaker identity remains unverified.</p>
      )}
    </aside>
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
