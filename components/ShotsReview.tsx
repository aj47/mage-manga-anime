"use client";

import { useEffect, useState } from "react";
import { ArrowRight, RotateCw } from "lucide-react";
import { approveShots, editPlan, redoKeyframe, restoreFilm, recoverRepaint } from "@/lib/client/actions";
import { GEMS, estimateFilm, gems, filmSeconds, shotTimes, type Shot } from "@/lib/film";
import type { Script, Film } from "@/lib/types";

const field =
  "w-full rounded-md border border-transparent bg-ink/60 px-2.5 py-1.5 text-sm outline-none transition placeholder:text-fog/50 hover:border-ash focus:border-fog";
const label = "mb-1 block text-xs uppercase tracking-wider text-fog";

/**
 * The pause before rendering. Each shot shows the keyframe the video model will animate
 * and the plan for how it moves. A frame costs a fraction of a film, so this is where a
 * bad frame gets redone and a wrong direction gets corrected, before the expensive step.
 */
export function ShotsReview({
  projectId,
  versionId,
  film,
  warning,
  script,
}: {
  script?: Script;
  projectId: string;
  versionId: string;
  film: Film;
  warning?: string;
}) {
  const plan = film.plan!;
  const seconds = filmSeconds(plan.shots.length, film.options.model);
  const times = shotTimes(plan, seconds);
  const painting = !!film.repaint || film.keyframes.some((frame) => !frame.url);
  const [preview, setPreview] = useState(false);
  const [selected, setSelected] = useState(0);
  const [fixes, setFixes] = useState<Record<number, string>>({});
  const concerns = plan.concerns ?? [];
  const duration = times[selected].to - times[selected].from;
  useEffect(() => {
    if (!preview) return;
    const timer = setTimeout(() => {
      if (selected === plan.shots.length - 1) setPreview(false);
      else setSelected(selected + 1);
    }, duration * 1000);
    return () => clearTimeout(timer);
  }, [preview, selected, duration, plan.shots.length]);
  const setShot = (index: number, change: Partial<Shot>) =>
    editPlan(projectId, versionId, (p) => ({ ...p, shots: p.shots.map((s, i) => (i === index ? { ...s, ...change } : s)) }));
  const vertical = film.options.format === "9:16";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-3xl uppercase">Review the shots</h2>
        <button
          className="text-sm text-paper underline"
          disabled={painting}
          onClick={() => restoreFilm(projectId, versionId)}
        >
          {film.history?.length ? "Cancel and return to film" : "Cancel draft"}
        </button>
      </div>
      <p className="my-3 text-sm text-fog">
        Timing preview · {seconds}s of still frames. Pick a shot to change its motion before rendering.
      </p>
      {(warning || plan.fallback || film.error || concerns.length > 0) && (
        <aside className="mb-4 rounded-xl border border-orange-400/40 bg-orange-400/10 p-4 text-sm" role="status">
          <strong>Review before spending gems</strong>
          {warning && <p>{warning}</p>}
          {plan.fallback && (
            <p>
              Visual direction was unavailable. This draft uses the storyboard. Verify every line, speaker and movement
              against the page.
            </p>
          )}
          {film.error && <p>{film.error}</p>}
          {film.error && film.repaint && (
            <div className="flex gap-3">
              <button onClick={() => recoverRepaint(projectId, versionId, false)}>Resume</button>
              <button onClick={() => recoverRepaint(projectId, versionId, true)}>Restore frame</button>
            </div>
          )}
          {concerns.map((c, i) => (
            <button
              key={i}
              className="mt-2 block text-left underline"
              onClick={() => {
                setSelected(c.shot - 1);
                setPreview(false);
              }}
            >
              Shot {c.shot} · {c.problem}
            </button>
          ))}
        </aside>
      )}
      {script && (
        <details className="mb-3 text-sm text-fog" open={!!plan.fallback || undefined}>
          <summary>Compare page dialogue · {script.panels.reduce((n, p) => n + p.dialogue.length, 0)} lines</summary>
          {script.panels.map((p, i) =>
            p.dialogue.map((d, j) => (
              <p key={i + "-" + j} className="mt-1">
                Panel {i + 1} · {d.speaker} · {d.line}
              </p>
            )),
          )}
        </details>
      )}
      <div className="flex gap-2">
        {film.keyframes.map((k, i) => (
          <button
            key={i}
            aria-label={"Review shot " + (i + 1)}
            aria-pressed={selected === i}
            className={"min-w-0 flex-1 overflow-hidden rounded border-2 " + (selected === i ? "border-seal" : "border-ash")}
            onClick={() => {
              setPreview(false);
              setSelected(i);
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {k.url && <img className="aspect-video w-full object-cover" src={k.url} alt="" />}
            <span className="text-xs">
              {i + 1} · {times[i].to - times[i].from}s
            </span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="mt-3 text-sm font-medium"
        disabled={painting}
        onClick={() => {
          setSelected(0);
          setPreview(!preview);
        }}
      >
        {preview ? "Stop preview" : "▶ Preview timing"}
      </button>
      {preview && film.keyframes[selected]?.url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={film.keyframes[selected].url}
          alt={"Shot " + (selected + 1)}
          className="mt-3 max-h-[46vh] w-full rounded bg-black object-contain"
        />
      )}
      <fieldset disabled={painting || preview} className={preview ? "hidden" : ""}>
        <ol className="mt-5 space-y-3">
          {plan.shots.map((shot, index) => {
            if (index !== selected) return null;
            const frame = film.keyframes[index];
            const suggestion = concerns.find((c) => c.shot === index + 1)?.fix ?? "";
            const correction = fixes[index] ?? suggestion;
            return (
              <li key={index} className="grid gap-3 rounded-xl border border-ash bg-coal p-3 sm:grid-cols-[13rem_1fr]">
                <div>
                  <div
                    className={`relative overflow-hidden rounded-lg bg-ash ${vertical ? "mx-auto aspect-[9/16] w-28" : "aspect-video"}`}
                  >
                    {frame?.url ? (
                      <a href={frame.url} target="_blank" rel="noreferrer" title="Open the full frame">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={frame.url} alt={`Keyframe ${index + 1}`} className="size-full animate-rise object-cover" />
                      </a>
                    ) : (
                      <span className="inking absolute inset-0 opacity-30" />
                    )}
                  </div>
                  <label className="mt-3 block">
                    <span className={label}>Frame correction</span>
                    <textarea
                      className={field}
                      rows={3}
                      maxLength={600}
                      placeholder="Describe what to change"
                      value={correction}
                      onChange={(e) => setFixes({ ...fixes, [index]: e.target.value })}
                    />
                  </label>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-fog">
                      Shot {index + 1} · {(times[index].to - times[index].from).toFixed(1)}s
                    </span>
                    <button
                      type="button"
                      disabled={!frame?.url}
                      title={`Paint this frame again, about ${GEMS.keyframe} gems`}
                      onClick={() => void redoKeyframe(projectId, versionId, index, correction)}
                      className="flex items-center gap-1.5 rounded-md border border-ash px-2 py-1 text-xs transition enabled:hover:border-fog disabled:opacity-40"
                    >
                      <RotateCw className="size-3.5" />
                      Redo · {GEMS.keyframe} gems
                    </button>
                  </div>
                </div>

                <div className="grid gap-2">
                  <label>
                    <span className={label}>
                      Relative duration · {times[index].to - times[index].from}s of {seconds}s
                    </span>
                    <input
                      className="w-full accent-seal"
                      type="range"
                      min={0.5}
                      max={Math.max(10, shot.seconds)}
                      step={0.5}
                      value={shot.seconds}
                      onChange={(e) => setShot(index, { seconds: Number(e.target.value) })}
                    />
                  </label>
                  <label>
                    <span className={label}>Camera</span>
                    <input
                      value={shot.camera}
                      maxLength={300}
                      onChange={(e) => setShot(index, { camera: e.target.value })}
                      className={field}
                    />
                  </label>
                  <label>
                    <span className={label}>Action</span>
                    <textarea
                      value={shot.action}
                      maxLength={700}
                      rows={3}
                      onChange={(e) => setShot(index, { action: e.target.value })}
                      className={`${field} resize-y`}
                    />
                  </label>
                  <label>
                    <span className={label}>Also moving</span>
                    <textarea
                      value={shot.moving}
                      maxLength={700}
                      rows={2}
                      onChange={(e) => setShot(index, { moving: e.target.value })}
                      className={`${field} resize-y`}
                    />
                  </label>
                  <div>
                    <span className={label}>Spoken line</span>
                    <div className="flex flex-wrap gap-1.5">
                      <input
                        value={shot.line?.speaker ?? ""}
                        maxLength={60}
                        placeholder="Who"
                        aria-label="Speaker"
                        onChange={(e) =>
                          setShot(index, {
                            line: { speaker: e.target.value, tone: shot.line?.tone ?? "", text: shot.line?.text ?? "" },
                          })
                        }
                        className={`${field} w-28!`}
                      />
                      <input
                        value={shot.line?.tone ?? ""}
                        maxLength={120}
                        placeholder="How it is said"
                        aria-label="Tone"
                        onChange={(e) =>
                          setShot(index, {
                            line: { speaker: shot.line?.speaker ?? "", tone: e.target.value, text: shot.line?.text ?? "" },
                          })
                        }
                        className={`${field} w-44!`}
                      />
                      <input
                        value={shot.line?.text ?? ""}
                        maxLength={300}
                        placeholder="No line in this shot"
                        aria-label="Line"
                        onChange={(e) =>
                          setShot(index, {
                            line: { speaker: shot.line?.speaker ?? "", tone: shot.line?.tone ?? "", text: e.target.value },
                          })
                        }
                        className={`${field} min-w-40 flex-1`}
                      />
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>

        <label className="mt-3 block rounded-xl border border-ash bg-coal p-3">
          <span className={label}>Sound</span>
          <input
            value={plan.sound}
            maxLength={500}
            onChange={(e) => editPlan(projectId, versionId, (p) => ({ ...p, sound: e.target.value }))}
            className={field}
          />
        </label>
      </fieldset>
      <div className="sticky bottom-0 -mx-2 mt-4 flex items-center justify-end gap-4 bg-gradient-to-t from-ink via-ink to-transparent px-2 pb-4 pt-8">
        <span className="text-sm text-fog">
          {painting ? "Painting the new frame" : `About ${gems(estimateFilm(film.options, plan.shots.length, 0))} gems`}
        </span>
        <button
          type="button"
          disabled={painting || preview}
          onClick={() => void approveShots(projectId)}
          className="flex items-center gap-2 rounded-full bg-seal px-6 py-3 font-medium text-white transition enabled:hover:brightness-110 disabled:opacity-40"
        >
          Render the film
          <ArrowRight className="size-4" />
        </button>
      </div>
    </div>
  );
}
