"use client";

import { useEffect, useRef } from "react";
import type { Media } from "@/lib/decisions";

/** A clip that loops silently while on screen and pauses when scrolled away. */
function Clip({ src, label }: { src: string; label: string }) {
  // Gallery films ship a poster beside them; evidence clips have one encoded next to the file.
  const poster = src.startsWith("/gallery/") ? src.replace(/film\.mp4$/, "poster.jpg") : src.replace(/\.mp4$/, ".poster.jpg");
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) video.play().catch(() => {});
        else video.pause();
      },
      { threshold: 0.35 },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  return <video ref={ref} src={src} aria-label={label} poster={poster} muted loop playsInline controls preload="none" />;
}

export function DecisionMedia({ items }: { items: Media[] }) {
  const tall = items.every((item) => item.tall);
  return (
    <div className="decision-media" data-count={Math.min(items.filter((item) => !item.wide).length, 4)} data-tall={tall || undefined}>
      {items.map((item) => (
        <figure key={item.src + item.caption} data-tall={item.tall || undefined} data-wide={item.wide || undefined}>
          {item.src.endsWith(".mp4") ? (
            <Clip src={item.src} label={item.caption} />
          ) : (
            <a href={item.src} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element -- local evidence, shown as captured */}
              <img src={item.src} alt={item.caption} loading="lazy" />
            </a>
          )}
          <figcaption>{item.caption}</figcaption>
        </figure>
      ))}
    </div>
  );
}
