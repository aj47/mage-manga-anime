"use client";

import { Maximize2, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";
import { findPanels, type PanelBox } from "@/lib/client/panels";
import { LAYOUTS } from "@/lib/styles";
import type { PageVersion, Script } from "@/lib/types";
import { Elapsed } from "./Elapsed";

interface Props {
  script?: Script;
  version?: PageVersion;
  /** The last finished page, shown under an edit while the new one is drawn. */
  previousUrl?: string;
  since: number;
  /** True while the storyboard is being reviewed: nothing is being drawn yet. */
  review?: boolean;
  error?: string;
  onRetry: () => void;
  /** The panel picked as the target of the next edit, and the callback that picks one. */
  target?: number;
  playback?: { active: number; seek: (i: number) => void; count?: number };
  onTarget?: (target: { index: number; box: PanelBox } | null) => void;
}

/**
 * The manga page. Until the drawing arrives it shows the storyboard: the script's panels
 * laid out as rough boxes with their captions, the way an editor's draft looks.
 */
export function PageSheet({
  script,
  version,
  previousUrl,
  since,
  review,
  error,
  onRetry,
  target,
  onTarget,
  playback,
}: Props) {
  const ready = version?.status === "ready" && version.url;
  // The drawing is revealed only once it has fully downloaded, never half-painted.
  const [loadedUrl, setLoadedUrl] = useState<string>();
  const shown = ready && loadedUrl === version.url;
  const [failedUrl, setFailedUrl] = useState<string>();
  const expired = !!ready && failedUrl === version.url;
  const working = !version?.interrupted && !expired && !shown && !error && !review;
  const [zoomed, setZoomed] = useState(false);

  // Panels are found from the page's own pixels once it is on screen, so each can be clicked.
  const [found, setFound] = useState<{ url: string; boxes: PanelBox[] }>();
  const shownUrl = shown ? version.url : undefined;
  useEffect(() => {
    if (!shownUrl) return;
    let current = true;
    findPanels(shownUrl)
      .then((boxes) => current && setFound({ url: shownUrl, boxes }))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [shownUrl]);
  const boxes = found && found.url === shownUrl ? found.boxes : [];

  return (
    <figure className="relative aspect-[2/3] w-full overflow-hidden rounded-sm bg-paper text-ink shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)]">
      {ready && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={version.url}
          src={version.url}
          alt={script ? `Manga page: ${script.title}` : "Manga page"}
          onError={() => setFailedUrl(version.url)}
          onLoad={() => setLoadedUrl(version.url)}
          className={`absolute inset-0 z-10 size-full object-contain transition-opacity duration-700 ${shown ? "opacity-100" : "opacity-0"}`}
        />
      )}
      {shown &&
        onTarget &&
        (!playback || playback.count === boxes.length) &&
        boxes.map((box, index) => (
          <button
            key={index}
            type="button"
            aria-label={`${playback ? "Play" : "Change"} panel ${index + 1}`}
            aria-pressed={(playback?.active ?? target) === index}
            onClick={() => (playback ? playback.seek(index) : onTarget(target === index ? null : { index, box }))}
            style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
            className={`group absolute z-20 outline-offset-[-3px] transition ${
              (playback?.active ?? target) === index ? "outline-[3px] outline-seal" : "outline-seal/70 hover:outline-[3px]"
            }`}
          >
            <span
              className={`absolute left-1.5 top-1.5 rounded-full bg-seal px-2 py-0.5 text-xs font-medium text-white transition ${
                (playback?.active ?? target) === index ? "opacity-100" : "opacity-0 group-hover:opacity-100"
              }`}
            >
              {playback ? index + 1 : target === index ? `Panel ${index + 1} selected` : `Change panel ${index + 1}`}
            </span>
          </button>
        ))}
      {shown && (
        <button
          type="button"
          aria-label="View the page full size"
          onClick={() => setZoomed(true)}
          className="absolute bottom-2 right-2 z-30 rounded-full bg-ink/80 p-2 text-paper opacity-70 transition hover:opacity-100"
        >
          <Maximize2 className="size-4" />
        </button>
      )}
      {zoomed && ready && (
        <button
          type="button"
          aria-label="Close full-size page"
          onClick={() => setZoomed(false)}
          className="fixed inset-0 z-50 cursor-zoom-out overflow-y-auto bg-ink/95 p-4 sm:p-8"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={version.url} alt="" className="mx-auto w-full max-w-4xl animate-rise rounded-sm" />
        </button>
      )}
      {shown ? null : previousUrl && !error ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={previousUrl} alt="" className="size-full object-contain opacity-40 blur-[2px]" />
      ) : (
        <Storyboard script={script} live={working} />
      )}

      {expired && (
        <p className="absolute inset-0 z-20 grid place-items-center bg-paper p-6 text-center text-ink">
          Page unavailable. This result may have expired.
        </p>
      )}
      {working && (
        <figcaption className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between bg-ink px-4 py-2.5 text-sm text-paper">
          <span className="flex items-center gap-2.5">
            <span className="size-2 animate-pulse rounded-full bg-seal" />
            {!script
              ? "Writing the script"
              : ready
                ? "Developing"
                : version?.revise && !version.routed
                  ? "Reading your note"
                  : version?.routed === "story"
                    ? "Storyboard rewritten · Drawing the new page"
                    : previousUrl
                      ? "Redrawing the page"
                      : "Drawing the page"}
          </span>
          <Elapsed since={since} />
        </figcaption>
      )}

      {error && !ready && (
        <div className="absolute inset-0 grid place-items-center bg-paper/90 p-8 text-center">
          <div>
            <p className="font-display text-2xl uppercase">That didn’t work</p>
            <p className="mx-auto mt-2 max-w-xs text-sm text-ink/70">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mx-auto mt-5 flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-paper"
            >
              <RotateCw className="size-4" />
              Try again
            </button>
          </div>
        </div>
      )}
    </figure>
  );
}

function Storyboard({ script, live }: { script?: Script; live: boolean }) {
  const count = script?.panels.length ?? 5;
  return (
    <div className="grid size-full grid-cols-6 grid-rows-6 gap-2 p-4 pb-14 sm:gap-2.5 sm:p-6 sm:pb-16">
      {LAYOUTS[count].map(([c1, c2, r1, r2], i) => {
        const panel = script?.panels[i];
        return (
          <div
            key={i}
            style={{ gridColumn: `${c1} / ${c2}`, gridRow: `${r1} / ${r2}`, animationDelay: `${i * 90}ms` }}
            className="tone relative animate-rise overflow-hidden border-[3px] border-ink"
          >
            {live && <div className="inking absolute inset-0" style={{ animationDelay: `${i * 250}ms` }} />}
            {panel && (
              <div className="relative flex h-full flex-col justify-between gap-1 p-2 sm:p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ink/60">
                  {i + 1} · {panel.shot}
                </p>
                <p className="line-clamp-4 w-fit bg-paper/85 text-xs leading-snug sm:text-[13px]">{panel.description}</p>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
