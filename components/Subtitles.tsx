"use client";

import { Captions, CaptionsOff } from "lucide-react";
import { useEffect, useState } from "react";
import { BurnUnsupported, burnSubtitles, saveAs } from "@/lib/client/subtitles";
import type { Cue } from "@/lib/subtitles";

/** Shows or hides the subtitles on the film beside it. */
export function SubtitleToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      title={on ? "Hide subtitles" : "Show the spoken lines on the film"}
      className="flex shrink-0 items-center gap-1.5 rounded-full border border-ash px-2.5 py-1 text-xs text-fog transition hover:border-fog aria-pressed:border-paper aria-pressed:text-paper"
    >
      {on ? <Captions size={14} /> : <CaptionsOff size={14} />}
      Subtitles
    </button>
  );
}

/**
 * The subtitle drawn over the film, inside a `.film-frame`. It sits where the burned-in
 * copy puts it and moves up only while the control bar is on screen.
 */
export function SubtitleLine({ text, raised }: { text?: string; raised: boolean }) {
  return text ? (
    <p className="subtitle" data-raised={raised}>
      {text}
    </p>
  ) : null;
}

/**
 * Downloads a copy of the film with the subtitles drawn into the picture, for places that
 * play it muted or cannot show a subtitle track. The copy is made in this browser. Once
 * made it stays as a link, because a browser may refuse a download that starts on its own
 * some seconds after the click that asked for it.
 */
export function BurnButton({ url, cues, name, className }: { url: string; cues: Cue[]; name: string; className: string }) {
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState<string>();
  const [made, setMade] = useState<string>();
  useEffect(() => () => void (made && URL.revokeObjectURL(made)), [made]);
  const busy = progress !== undefined;
  async function burn() {
    setError(undefined);
    setProgress(0);
    try {
      const copy = URL.createObjectURL(await burnSubtitles(url, cues, setProgress));
      setMade(copy);
      saveAs(copy, name);
    } catch (problem) {
      setError(
        problem instanceof BurnUnsupported
          ? "This browser cannot burn subtitles in. Try a current Chrome, Edge or Safari."
          : "The subtitled copy could not be made. Try again.",
      );
    } finally {
      setProgress(undefined);
    }
  }
  if (made)
    return (
      <a href={made} download={name} className={className}>
        <Captions size={16} />
        Save subtitled film
      </a>
    );
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={burn}
        title="A copy of the film with the subtitles drawn into the picture. Made in this browser, free."
        className={className}
      >
        <Captions size={16} />
        {busy ? `Burning in subtitles · ${Math.round(progress * 100)}%` : "Download with subtitles"}
      </button>
      {error && (
        <span role="alert" className="text-sm text-orange-300">
          {error}
        </span>
      )}
    </>
  );
}
