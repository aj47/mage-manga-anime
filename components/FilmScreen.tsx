"use client";

import { Download, Play, RotateCw } from "lucide-react";
import { useState } from "react";
import { downloadUrl } from "@/lib/client/api";
import type { Film } from "@/lib/types";
import { Elapsed } from "./Elapsed";

interface Props {
  /** The finished page this film is made from, if there is one yet. */
  pageUrl?: string;
  film?: Film;
  /** False when the page is already in colour and needs no colour key. */
  needsColour: boolean;
  fileName: string;
  onAnimate: () => void;
}

/** The 16:9 screen: an invitation to animate, then progress, then the film itself. */
export function FilmScreen({ pageUrl, film, needsColour, fileName, onAnimate }: Props) {
  // Autoplay only a film that finished while this screen was open, not one from an earlier visit.
  const [seen, setSeen] = useState(film?.status);
  const [fresh, setFresh] = useState(false);
  if (film?.status !== seen) {
    setSeen(film?.status);
    setFresh(seen === "pending" && film?.status === "ready");
  }

  if (film?.status === "ready" && film.url) {
    return (
      <div>
        <video
          key={film.url}
          src={film.url}
          controls
          playsInline
          loop
          autoPlay={fresh}
          className="aspect-video w-full rounded-lg bg-black shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)]"
        />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <a
            href={downloadUrl(film.url, fileName)}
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
        </div>
      </div>
    );
  }

  return (
    <div className="relative grid aspect-video w-full place-items-center overflow-hidden rounded-lg border border-ash bg-coal">
      {(film?.colourUrl ?? pageUrl) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={film?.colourUrl ?? pageUrl}
          alt=""
          className="absolute inset-0 size-full scale-110 object-cover opacity-30 blur-xl"
        />
      )}
      <div className="relative px-6 text-center">
        {film?.status === "pending" ? (
          <>
            <p className="flex items-center justify-center gap-2.5 text-sm uppercase tracking-[0.2em] text-seal">
              <span className="size-2 animate-pulse rounded-full bg-seal" />
              In production · <Elapsed since={film.createdAt} />
            </p>
            <p className="mt-3 font-display text-3xl uppercase sm:text-4xl">
              {film.requestId
                ? `Animating ${film.seconds} seconds`
                : needsColour && !film.colourUrl
                  ? "Colouring the page"
                  : "Planning the shots"}
            </p>
            <p className="mx-auto mt-3 max-w-sm text-sm text-fog">
              {film.requestId
                ? "The last step. You can leave this tab; reloading picks it back up."
                : needsColour && !film.colourUrl
                  ? "Step 1 of 3. The film takes its colours from a painted copy of your page."
                  : "Step 2 of 3. The director is reading your page and writing the shot list."}
            </p>
          </>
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
              className="group mx-auto flex items-center gap-3 rounded-full bg-seal py-3 pl-4 pr-6 text-lg font-medium text-white transition enabled:hover:scale-[1.03] enabled:hover:brightness-110 disabled:bg-ash disabled:text-fog"
            >
              <span className="grid size-9 place-items-center rounded-full bg-white/20">
                <Play className="size-4 fill-current" />
              </span>
              Animate this page
            </button>
            <p className="mx-auto mt-4 max-w-xs text-sm text-fog">
              {pageUrl
                ? "One anime clip, every panel a shot, with voices and sound."
                : "The film is made from your finished page."}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
