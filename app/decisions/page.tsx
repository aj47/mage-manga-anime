import { existsSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/Brand";
import { DecisionMedia } from "@/components/DecisionMedia";
import { chapters, notCopied, openQuestions } from "@/lib/decisions";
import "./decisions.css";

export const metadata: Metadata = {
  title: "Koma: every decision and why",
  description: "Each product and technical decision behind Koma, with the reason and the evidence: bake-off outputs, test films and screenshots.",
};

/** Drop any evidence file that is not in /public, so a missing capture never shows as a broken image. */
const present = (src: string) => existsSync(path.join(process.cwd(), "public", src));

export default function Decisions() {
  const shown = chapters.map((chapter) => ({
    ...chapter,
    decisions: chapter.decisions.map((d) => ({ ...d, media: d.media?.filter((item) => present(item.src)) })),
  }));
  const total = shown.reduce((sum, chapter) => sum + chapter.decisions.length, 0);

  return (
    <>
      <header className="masthead">
        <div className="shell masthead-inner">
          <Link href="/" aria-label="Koma home" className="rounded-sm">
            <Brand />
          </Link>
          <Link href="/" className="help-link decisions-back">
            Open the studio
          </Link>
        </div>
      </header>

      <main className="decisions shell">
        <section className="decisions-hero">
          <p className="decisions-eyebrow">Decision log · 18 to 19 December 2026</p>
          <h1 className="font-display">
            Every decision, <span>and why</span>
          </h1>
          <p className="decisions-lede">
            {total} decisions behind Koma, each with the reason and the evidence: bake-off outputs from the Mage API, test
            films, and screenshots of the studio. Clips play muted; unmute any of them to hear the voices.
          </p>
          <nav className="decisions-toc" aria-label="Chapters">
            {shown.map((chapter, i) => (
              <a key={chapter.id} href={`#${chapter.id}`}>
                <span>{String(i + 1).padStart(2, "0")}</span>
                {chapter.title}
              </a>
            ))}
            <a href="#open">
              <span>{String(shown.length + 1).padStart(2, "0")}</span>
              Still open
            </a>
          </nav>
        </section>

        {shown.map((chapter, i) => (
          <section key={chapter.id} id={chapter.id} className="decisions-chapter">
            <header>
              <span className="font-display">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <h2 className="font-display">{chapter.title}</h2>
                {chapter.intro && <p>{chapter.intro}</p>}
              </div>
            </header>

            {chapter.decisions.map((d) => (
              <article key={d.id} id={d.id} className="decision" data-media={d.media?.length ? true : undefined}>
                <div className="decision-text">
                  <p className="decision-date">{d.date}</p>
                  <h3>
                    <a href={`#${d.id}`}>{d.title}</a>
                  </h3>
                  <p>{d.why}</p>
                  {d.facts && (
                    <ul className="decision-facts">
                      {d.facts.map((fact) => (
                        <li key={fact}>{fact}</li>
                      ))}
                    </ul>
                  )}
                  {d.open && (
                    <p className="decision-open">
                      <strong>Not yet proven.</strong> {d.open}
                    </p>
                  )}
                </div>
                {d.media && d.media.length > 0 && <DecisionMedia items={d.media} />}
              </article>
            ))}
          </section>
        ))}

        <section id="open" className="decisions-chapter decisions-closing">
          <header>
            <span className="font-display">{String(shown.length + 1).padStart(2, "0")}</span>
            <div>
              <h2 className="font-display">Still open</h2>
              <p>{notCopied}</p>
            </div>
          </header>
          <ul>
            {openQuestions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
          <p className="decisions-source">
            The full running log, with every number and test, is{" "}
            <a href="https://github.com/aj47/mage-manga-anime/blob/main/DECISIONS.md">DECISIONS.md in the repository</a>.
          </p>
        </section>
      </main>
    </>
  );
}
