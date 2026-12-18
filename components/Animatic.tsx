"use client";

import { useEffect, useState, type ReactNode } from "react";
import { shotTimes, type Plan } from "@/lib/film";

interface Props {
  /** One keyframe per shot, in order. */
  frames: (string | undefined)[];
  plan: Plan;
  seconds: number;
  vertical?: boolean;
  /** Told which shot is on screen, so a thumbnail row can follow along. */
  onShot?: (index: number) => void;
  /** Shown over the top of the frame, such as a status line. */
  children?: ReactNode;
}

/**
 * The film as timed stills: each keyframe held for the length of its shot, cut to the next
 * the way the film will cut, with the spoken line as a caption. It loops. This is what the
 * shot plan says, not a preview of the motion, and it costs nothing to play.
 */
export function Animatic({ frames, plan, seconds, vertical, onShot, children }: Props) {
  const times = shotTimes(plan, seconds);
  const [index, setIndex] = useState(0);
  const shot = Math.min(index, times.length - 1);
  const length = times[shot].to - times[shot].from;
  useEffect(() => {
    onShot?.(shot);
    const timer = setTimeout(() => setIndex((shot + 1) % times.length), length * 1000);
    return () => clearTimeout(timer);
  }, [shot, length, times.length, onShot]);
  const line = plan.shots[shot]?.line;

  return (
    <div
      className={
        "relative overflow-hidden rounded-lg bg-black shadow-xl " +
        (vertical ? "mx-auto aspect-[9/16] max-h-[70dvh]" : "aspect-video w-full")
      }
    >
      {frames[shot] && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={frames[shot]} alt={`Shot ${shot + 1} of ${times.length}`} className="size-full object-cover" />
      )}
      {children && (
        <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/80 to-transparent p-3 pb-8 sm:p-4 sm:pb-10">
          {children}
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-3 pb-2 pt-10 sm:px-4">
        {line?.text.trim() && (
          <p className="mx-auto mb-2 max-w-xl text-center text-sm leading-snug sm:text-base">
            <span className="text-paper/60">{line.speaker} · </span>
            {line.text}
          </p>
        )}
        <div className="flex gap-1" aria-hidden>
          {times.map((time, i) => (
            <span
              key={i}
              style={{ flexGrow: time.to - time.from }}
              className={"h-1 basis-0 rounded-full " + (i === shot ? "bg-seal" : i < shot ? "bg-paper/60" : "bg-paper/25")}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
