"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { readShare, type Shared } from "@/lib/client/share";
import { getStyle } from "@/lib/styles";

const subscribe = (listener: () => void) => {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
};

/** The public view of one project: the page and its film, from a share link or the gallery. */
export function Showcase() {
  const hash = useSyncExternalStore(
    subscribe,
    () => location.hash,
    () => "",
  );
  const [state, setState] = useState<{ hash: string; shared: Shared | null }>();
  useEffect(() => {
    let current = true;
    void readShare(hash).then((shared) => current && setState({ hash, shared }));
    return () => {
      current = false;
    };
  }, [hash]);

  const shared = state?.hash === hash ? state.shared : undefined;

  return (
    <>
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" className="flex items-baseline gap-2">
          <span className="font-display text-2xl leading-none tracking-wide">KOMA</span>
          <span className="text-xs text-fog">コマ</span>
        </Link>
        <Link
          href={shared ? `/?idea=${encodeURIComponent(shared.idea)}&style=${shared.style}` : "/"}
          className="flex items-center gap-2 rounded-full bg-seal px-4 py-2 text-sm font-medium text-white transition hover:brightness-110"
        >
          Make your own
          <ArrowRight className="size-4" />
        </Link>
      </header>

      {shared === null && (
        <main className="mx-auto grid w-full max-w-3xl flex-1 place-items-center px-5 pb-24 text-center">
          <div>
            <h1 className="font-display text-5xl uppercase">Nothing here</h1>
            <p className="mt-3 text-fog">This link is incomplete or has expired. Shared pages and films stay up for 30 days.</p>
          </div>
        </main>
      )}

      {shared && (
        <main
          style={{ "--sheet": "clamp(20rem, calc((100dvh - 9rem) * 2 / 3), 34rem)" } as React.CSSProperties}
          className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-x-14 gap-y-7 px-5 pb-16 pt-2 sm:px-8 lg:grid-cols-[var(--sheet)_minmax(0,1fr)]"
        >
          <a href={shared.pageUrl} target="_blank" rel="noreferrer" className="block lg:row-span-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={shared.pageUrl}
              alt={`Manga page: ${shared.title}`}
              className="w-full rounded-sm bg-paper shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)]"
            />
          </a>
          <div>
            <p className="text-sm font-medium uppercase tracking-[0.2em] text-seal">{getStyle(shared.style).label}</p>
            <h1 className="mt-3 font-display text-4xl uppercase leading-none sm:text-6xl">{shared.title}</h1>
            <p className="mt-4 max-w-2xl text-lg text-fog">{shared.logline}</p>
            {shared.filmUrl && (
              <video
                src={shared.filmUrl}
                poster={shared.posterUrl}
                controls
                playsInline
                loop
                className="mt-8 aspect-video w-full rounded-lg bg-black shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)]"
              />
            )}
            <p className="mt-6 text-sm text-fog">
              Made from one line: <span className="text-paper">“{shared.idea}”</span>
            </p>
          </div>
        </main>
      )}
    </>
  );
}
