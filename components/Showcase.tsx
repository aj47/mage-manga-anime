"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { openExample } from "@/lib/client/actions";
import { readShare, type Shared } from "@/lib/client/share";
import { hasExample } from "@/lib/examples";
import { Playback } from "./Playback";
import { BurnButton } from "./Subtitles";
import { downloadUrl } from "@/lib/client/api";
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
  const router = useRouter();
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
            <p className="mt-3 text-fog">
              This link is incomplete or has expired. Shared pages and films stay up for 30 days.
            </p>
          </div>
        </main>
      )}

      {shared && (
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 sm:px-8">
          <p className="eyebrow">
            {getStyle(shared.style).plain} · {shared.expires ? "Shared scene" : "Made with Koma"}
          </p>
          <h1 className="mt-2 font-display text-4xl uppercase sm:text-6xl">{shared.title}</h1>
          <p className="my-4 max-w-3xl text-fog">{shared.logline}</p>
          <Playback key={hash} item={shared} />
          <div className="mt-6 flex flex-wrap items-center gap-4 text-sm">
            {shared.slug && hasExample(shared.slug) && (
              <button
                title="Opens the storyboard, keyframes, shot plan and check behind this film. Costs nothing."
                className="rounded-full bg-paper px-4 py-2 font-medium text-ink transition hover:brightness-110"
                onClick={() => {
                  if (openExample(shared.slug!)) router.push("/");
                }}
              >
                See how it was made
              </button>
            )}
            <a className="underline" href={downloadUrl(shared.pageUrl, "koma-page.jpg")} download="koma-page.jpg">
              Download page
            </a>
            {shared.filmUrl && (
              <a className="underline" href={downloadUrl(shared.filmUrl, "koma-film.mp4")} download="koma-film.mp4">
                Download film
              </a>
            )}
            {shared.filmUrl && !!shared.cues?.length && (
              <BurnButton
                key={shared.filmUrl}
                url={downloadUrl(shared.filmUrl, "koma-film.mp4")}
                cues={shared.cues}
                name="koma-film-subtitled.mp4"
                className="flex items-center gap-1.5 underline disabled:text-fog disabled:no-underline"
              />
            )}
            {shared.expires && <span className="text-fog">Save by {new Date(shared.expires).toLocaleDateString()}</span>}
          </div>
          <p className="mt-4 text-fog">Original idea · {shared.idea}</p>
        </main>
      )}
    </>
  );
}
