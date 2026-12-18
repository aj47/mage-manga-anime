"use client";

import { Download, Package } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { downloadUrl } from "@/lib/client/api";
import { cropPanels, cutShot, exportEverything, fetchBlob, type Scene } from "@/lib/client/export";
import { findPanels, type PanelBox } from "@/lib/client/panels";
import { BurnUnsupported, saveAs } from "@/lib/client/subtitles";
import { toSrt } from "@/lib/export";

interface Props extends Omit<Scene, "boxes"> {
  /** Starts every file name, such as "last-letter". */
  name: string;
  /** Known panel boxes. Without them, the panels are found from the page. */
  boxes?: PanelBox[];
}

const pill = "rounded-full border border-ash px-3 py-1.5 text-sm transition hover:border-fog disabled:opacity-50";

/**
 * Every piece of a scene as its own file: the page and each panel, each anime frame, the
 * film and each shot, the subtitles, or all of it in one zip. Files the browser has to make
 * (a cropped panel, a cut shot, the zip) are made here, free; the rest are plain downloads.
 */
export function ExportPanel({ name, pageUrl, boxes: known, frames, filmUrl, starts, cues, story }: Props) {
  const [found, setFound] = useState<{ url: string; boxes: PanelBox[] }>();
  useEffect(() => {
    if (known) return;
    let current = true;
    findPanels(pageUrl)
      .then((boxes) => current && setFound({ url: pageUrl, boxes }))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [pageUrl, known]);
  const boxes = known ?? (found?.url === pageUrl ? found.boxes : []);

  // One job at a time: which button is working, and how far along it is.
  const [busy, setBusy] = useState<{ key: string; progress?: number }>();
  const [problem, setProblem] = useState<string>();
  const [archive, setArchive] = useState<string>();
  useEffect(() => () => void (archive && URL.revokeObjectURL(archive)), [archive]);
  const save = (blob: Blob, file: string) => {
    const url = URL.createObjectURL(blob);
    saveAs(url, file);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  async function run(key: string, work: (progress: (value: number) => void) => Promise<void>) {
    setProblem(undefined);
    setBusy({ key });
    try {
      await work((progress) => setBusy({ key, progress }));
    } catch (error) {
      setProblem(
        error instanceof BurnUnsupported
          ? "This browser cannot cut video. Try a current Chrome, Edge or Safari."
          : "That file could not be made. Try again.",
      );
    } finally {
      setBusy(undefined);
    }
  }
  const working = (key: string, label: ReactNode) =>
    busy?.key === key ? (busy.progress === undefined ? "Working…" : `${Math.round(busy.progress * 100)}%`) : label;
  const page = pageUrl.match(/\.(png|jpe?g|webp)(\?|$)/i)?.[1] ?? "png";

  return (
    <details className="mt-4 rounded-xl border border-ash p-3 text-sm">
      <summary className="flex items-center gap-2 text-fog">
        <Download size={15} /> Export · every panel, frame and shot, or all of it
      </summary>
      <dl className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-[5.5rem_1fr]">
        <dt className="pt-1.5 text-fog">Page</dt>
        <dd className="flex flex-wrap gap-1.5">
          <a className={pill} href={downloadUrl(pageUrl, `${name}-page.${page}`)} download={`${name}-page.${page}`}>
            Whole page
          </a>
          {boxes.map((_, i) => (
            <button
              key={i}
              type="button"
              className={pill}
              disabled={!!busy}
              onClick={() =>
                run(`panel-${i}`, async () => {
                  const [panel] = await cropPanels(await fetchBlob(pageUrl, "page"), [boxes[i]]);
                  save(panel, `${name}-panel-${i + 1}.png`);
                })
              }
            >
              {working(`panel-${i}`, `Panel ${i + 1}`)}
            </button>
          ))}
          {!boxes.length && <span className="self-center text-xs text-fog">This page has no clear gutters to cut panels along.</span>}
        </dd>

        {frames.some(Boolean) && (
          <>
            <dt className="pt-1.5 text-fog">Frames</dt>
            <dd className="flex flex-wrap gap-1.5">
              {frames.map(
                (url, i) =>
                  url && (
                    <a key={i} className={pill} href={downloadUrl(url, `${name}-frame-${i + 1}.jpg`)} download={`${name}-frame-${i + 1}.jpg`}>
                      Frame {i + 1}
                    </a>
                  ),
              )}
            </dd>
          </>
        )}

        {filmUrl && (
          <>
            <dt className="pt-1.5 text-fog">Film</dt>
            <dd className="flex flex-wrap gap-1.5">
              <a className={pill} href={downloadUrl(filmUrl, `${name}-film.mp4`)} download={`${name}-film.mp4`}>
                Whole film
              </a>
              {starts?.map((from, i) => (
                <button
                  key={i}
                  type="button"
                  className={pill}
                  disabled={!!busy}
                  title="This shot as its own clip, cut on the film's cuts, with its sound"
                  onClick={() =>
                    run(`shot-${i}`, async (progress) => {
                      const film = await fetchBlob(filmUrl, "film.mp4");
                      save(await cutShot(film, from, starts[i + 1], progress), `${name}-shot-${i + 1}.mp4`);
                    })
                  }
                >
                  {working(`shot-${i}`, `Shot ${i + 1}`)}
                </button>
              ))}
              {!!cues?.length && (
                <button
                  type="button"
                  className={pill}
                  title="A subtitle file that video editors and video sites accept"
                  onClick={() => save(new Blob([toSrt(cues)], { type: "application/x-subrip" }), `${name}-subtitles.srt`)}
                >
                  Subtitles .srt
                </button>
              )}
            </dd>
          </>
        )}

        <dt className="pt-1.5 text-fog">All of it</dt>
        <dd className="flex flex-wrap items-center gap-2">
          {archive ? (
            <a className={pill + " border-paper"} href={archive} download={`${name}.zip`}>
              Save {name}.zip
            </a>
          ) : (
            <button
              type="button"
              className={pill + " flex items-center gap-2"}
              disabled={!!busy}
              onClick={() =>
                run("zip", async (progress) => {
                  const { blob, missed } = await exportEverything({ pageUrl, boxes, frames, filmUrl, starts, cues, story }, progress);
                  const url = URL.createObjectURL(blob);
                  setArchive(url);
                  saveAs(url, `${name}.zip`);
                  if (missed.length) setProblem(`Left out, because it could not be fetched or made: ${missed.join(", ")}.`);
                })
              }
            >
              <Package size={15} />
              {working("zip", "Everything in one zip")}
            </button>
          )}
          <span className="text-xs text-fog">Page, panels, frames, film, shots, subtitles and the story as JSON.</span>
        </dd>
      </dl>
      {problem && (
        <p role="alert" className="mt-3 text-orange-300">
          {problem}
        </p>
      )}
    </details>
  );
}
