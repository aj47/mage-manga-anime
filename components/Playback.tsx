"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, Play } from "lucide-react";
import type { Shared } from "@/lib/client/share";
import { findPanels, type PanelBox } from "@/lib/client/panels";
import { usePlayerControls, useSubtitleChoice, useSubtitles } from "@/lib/client/subtitles";
import { SubtitleLine, SubtitleToggle } from "./Subtitles";

export function usePlayback(url?: string, starts?: number[], initial = 0) {
  const video = useRef<HTMLVideoElement>(null);
  const [position, setPosition] = useState({ url, index: initial });
  const active = position.url === url ? position.index : initial;
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const el = video.current;
    if (!el || !starts?.length) return;
    const sync = (time: number) => {
      let next = 0;
      while (next + 1 < starts.length && time + 0.001 >= starts[next + 1]) next++;
      setPosition((old) => (old.url === url && old.index === next ? old : { url, index: next }));
    };
    let id = 0;
    const frame: VideoFrameRequestCallback = (_, data) => {
      if (!el.paused) sync(data.mediaTime);
      id = el.requestVideoFrameCallback(frame);
    };
    const tick = () => sync(el.currentTime);
    if (el.requestVideoFrameCallback) id = el.requestVideoFrameCallback(frame);
    else el.addEventListener("timeupdate", tick);
    el.addEventListener("seeked", tick);
    el.addEventListener("play", tick);
    return () => {
      if (id) el.cancelVideoFrameCallback(id);
      el.removeEventListener("timeupdate", tick);
      el.removeEventListener("seeked", tick);
      el.removeEventListener("play", tick);
    };
  }, [url, starts]);
  function seek(index: number) {
    const el = video.current;
    if (!el) return;
    setPosition({ url, index });
    setStarted(true);
    el.muted = false; // Every play here starts from a tap, so the browser allows sound.
    el.currentTime = (starts?.[index] ?? 0) + 0.008;
    void el.play().catch(() => {
      /* Native controls remain available. */
    });
  }
  return { video, seek, active, started, setStarted };
}

export function Playback({ item, playOnOpen = false }: { item: Shared; playOnOpen?: boolean }) {
  const { filmUrl, pageUrl, posterUrl, starts, focus, vertical, cues } = item;
  const { video, seek, active, started, setStarted } = usePlayback(filmUrl, starts, focus);
  const [subtitled, setSubtitled] = useSubtitleChoice();
  const line = useSubtitles(video, cues, subtitled, filmUrl, setSubtitled);
  const controls = usePlayerControls(video, filmUrl) && started;
  const [detected, setDetected] = useState<PanelBox[]>([]);
  const [pageError, setPageError] = useState(false);
  const [filmError, setFilmError] = useState(false);
  const boxes = item.boxes ?? detected;
  useEffect(() => {
    if (item.boxes || !starts?.length) return;
    let disposed = false;
    findPanels(pageUrl)
      .then((found) => {
        if (!disposed) setDetected(found);
      })
      .catch(() => {});
    return () => {
      disposed = true;
    };
  }, [pageUrl, item.boxes, starts]);
  const crop = boxes.length === starts?.length ? boxes[active] : undefined;
  const linked = !!filmUrl && !filmError && !!starts?.length;
  return (
    <div className={filmUrl ? "paired" : "max-w-md"}>
      <div className="min-w-0">
        {linked && crop && !pageError && (
          <button
            style={{ aspectRatio: String((2 * crop.w) / (3 * crop.h)) }}
            className="phone-panel relative w-full overflow-hidden rounded-sm bg-coal"
            onClick={() => seek(active)}
            aria-label={"Replay panel " + (active + 1)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pageUrl}
              alt=""
              className="absolute max-w-none max-h-none"
              style={{
                width: 100 / crop.w + "%",
                height: 100 / crop.h + "%",
                left: (-100 * crop.x) / crop.w + "%",
                top: (-100 * crop.y) / crop.h + "%",
              }}
            />
          </button>
        )}
        <div className="whole-page relative aspect-[2/3] overflow-hidden rounded-sm bg-coal shadow-xl">
          {!pageError ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={pageUrl}
              className="size-full object-contain"
              alt={item.title + " manga page"}
              onError={() => setPageError(true)}
            />
          ) : (
            <p className="p-3 text-xs">Page unavailable. It may have expired.</p>
          )}
          {linked &&
            !pageError &&
            boxes.length === starts.length &&
            boxes.map((box, i) => (
              <button
                key={i}
                onClick={() => seek(i)}
                aria-label={"Play panel " + (i + 1)}
                aria-pressed={active === i}
                className="panel-zone"
                style={{
                  left: box.x * 100 + "%",
                  top: box.y * 100 + "%",
                  width: box.w * 100 + "%",
                  height: box.h * 100 + "%",
                }}
              >
                <span>{i + 1}</span>
              </button>
            ))}
        </div>
        {!pageError && (
          <a
            className="mt-2 flex items-center gap-1 text-xs text-fog hover:text-paper"
            target="_blank"
            rel="noreferrer"
            href={pageUrl}
          >
            Full page <ExternalLink size={12} />
          </a>
        )}
      </div>
      {filmUrl && (
        <div className="min-w-0">
          <div
            className={
              "film-frame relative overflow-hidden rounded-md bg-black " +
              (vertical ? "mx-auto aspect-[9/16] max-h-[65vh]" : "aspect-video")
            }
          >
            <video
              ref={video}
              src={filmUrl}
              poster={posterUrl}
              playsInline
              autoPlay={playOnOpen}
              preload="metadata"
              controls={controls}
              onError={() => setFilmError(true)}
              onPlay={() => setStarted(true)}
              className="size-full object-contain"
              aria-label={item.title + " film"}
            />
            <SubtitleLine text={filmError ? undefined : line} raised={controls} />
            {filmError ? (
              <p className="absolute inset-0 grid place-items-center bg-coal p-4 text-sm">
                Film unavailable. This link may have expired.
              </p>
            ) : (
              !started && (
                <button className="watch" aria-label="Play film from start" onClick={() => seek(0)}>
                  <span>
                    <Play size={18} fill="currentColor" /> Play film
                  </span>
                </button>
              )
            )}
          </div>
          {linked && (
            <div className="mt-2 flex items-center gap-1.5" aria-label="Jump to panel">
              {starts.map((_, i) => (
                <button
                  key={i}
                  className="cut"
                  onClick={() => seek(i)}
                  aria-label={"Shot " + (i + 1)}
                  aria-pressed={i === active}
                >
                  0{i + 1}
                </button>
              ))}
            </div>
          )}
          <div className="mt-1 flex items-center justify-between gap-3 text-xs text-fog">
            {linked && (
              <span>
                {item.approximate
                  ? "Approximate timings"
                  : boxes.length === starts.length
                    ? "Tap a panel to play"
                    : "Choose a shot"}
              </span>
            )}
            <span className="ml-auto flex items-center gap-3">
              {starts?.length ? active + 1 + " / " + starts.length : ""}
              {!!cues?.length && !filmError && <SubtitleToggle on={subtitled} onChange={setSubtitled} />}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
