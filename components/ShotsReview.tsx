"use client";

import { ArrowRight, RotateCw } from "lucide-react";
import { approveShots, editPlan, redoKeyframe } from "@/lib/client/actions";
import { GEMS, estimateFilm, gems, shotTimes, type Shot } from "@/lib/film";
import type { Film } from "@/lib/types";

const field =
  "w-full rounded-md border border-transparent bg-ink/60 px-2.5 py-1.5 text-sm outline-none transition placeholder:text-fog/50 hover:border-ash focus:border-fog";
const label = "mb-1 block text-xs uppercase tracking-wider text-fog";

/**
 * The pause before rendering. Each shot shows the keyframe the video model will animate
 * and the plan for how it moves. A frame costs a fraction of a film, so this is where a
 * bad frame gets redone and a wrong direction gets corrected, before the expensive step.
 */
export function ShotsReview({ projectId, versionId, film }: { projectId: string; versionId: string; film: Film }) {
  const plan = film.plan!;
  const times = shotTimes(plan, film.seconds || plan.shots.reduce((sum, shot) => sum + shot.seconds, 0));
  const painting = film.keyframes.some((frame) => !frame.url);
  const setShot = (index: number, change: Partial<Shot>) =>
    editPlan(projectId, versionId, (p) => ({ ...p, shots: p.shots.map((s, i) => (i === index ? { ...s, ...change } : s)) }));
  const vertical = film.options.format === "9:16";

  return (
    <div>
      <h2 className="font-display text-3xl uppercase">Review the shots</h2>
      <p className="mt-2 max-w-2xl text-sm text-fog">
        These frames are what gets animated, and the text is how each one moves. Redo a frame or rewrite its movement
        now; the render is the expensive step.
      </p>

      <ol className="mt-5 space-y-3">
        {plan.shots.map((shot, index) => {
          const frame = film.keyframes[index];
          return (
            <li key={index} className="grid gap-3 rounded-xl border border-ash bg-coal p-3 sm:grid-cols-[13rem_1fr]">
              <div>
                <div className={`relative overflow-hidden rounded-lg bg-ash ${vertical ? "mx-auto aspect-[9/16] w-28" : "aspect-video"}`}>
                  {frame?.url ? (
                    <a href={frame.url} target="_blank" rel="noreferrer" title="Open the full frame">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={frame.url} alt={`Keyframe ${index + 1}`} className="size-full animate-rise object-cover" />
                    </a>
                  ) : (
                    <span className="inking absolute inset-0 opacity-30" />
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-xs text-fog">
                    Shot {index + 1} · {(times[index].to - times[index].from).toFixed(1)}s
                  </span>
                  <button
                    type="button"
                    disabled={!frame?.url}
                    title={`Paint this frame again, about ${GEMS.keyframe} gems`}
                    onClick={() => void redoKeyframe(projectId, versionId, index)}
                    className="flex items-center gap-1.5 rounded-md border border-ash px-2 py-1 text-xs transition enabled:hover:border-fog disabled:opacity-40"
                  >
                    <RotateCw className="size-3.5" />
                    Redo frame
                  </button>
                </div>
              </div>

              <div className="grid gap-2">
                <label>
                  <span className={label}>Camera</span>
                  <input value={shot.camera} maxLength={300} onChange={(e) => setShot(index, { camera: e.target.value })} className={field} />
                </label>
                <label>
                  <span className={label}>Action</span>
                  <textarea value={shot.action} maxLength={700} rows={3} onChange={(e) => setShot(index, { action: e.target.value })} className={`${field} resize-y`} />
                </label>
                <label>
                  <span className={label}>Also moving</span>
                  <textarea value={shot.moving} maxLength={700} rows={2} onChange={(e) => setShot(index, { moving: e.target.value })} className={`${field} resize-y`} />
                </label>
                <div>
                  <span className={label}>Spoken line</span>
                  <div className="flex flex-wrap gap-1.5">
                    <input
                      value={shot.line?.speaker ?? ""}
                      maxLength={60}
                      placeholder="Who"
                      aria-label="Speaker"
                      onChange={(e) => setShot(index, { line: { speaker: e.target.value, tone: shot.line?.tone ?? "", text: shot.line?.text ?? "" } })}
                      className={`${field} w-28!`}
                    />
                    <input
                      value={shot.line?.tone ?? ""}
                      maxLength={120}
                      placeholder="How it is said"
                      aria-label="Tone"
                      onChange={(e) => setShot(index, { line: { speaker: shot.line?.speaker ?? "", tone: e.target.value, text: shot.line?.text ?? "" } })}
                      className={`${field} w-44!`}
                    />
                    <input
                      value={shot.line?.text ?? ""}
                      maxLength={300}
                      placeholder="No line in this shot"
                      aria-label="Line"
                      onChange={(e) => setShot(index, { line: { speaker: shot.line?.speaker ?? "", tone: shot.line?.tone ?? "", text: e.target.value } })}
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
        <input value={plan.sound} maxLength={500} onChange={(e) => editPlan(projectId, versionId, (p) => ({ ...p, sound: e.target.value }))} className={field} />
      </label>

      <div className="sticky bottom-0 -mx-2 mt-4 flex items-center justify-end gap-4 bg-gradient-to-t from-ink via-ink to-transparent px-2 pb-4 pt-8">
        <span className="text-sm text-fog">
          {painting ? "Painting the new frame" : `About ${gems(estimateFilm(film.options, plan.shots.length, 0))} gems`}
        </span>
        <button
          type="button"
          disabled={painting}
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
