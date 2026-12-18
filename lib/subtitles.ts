import type { Plan } from "./film";
import type { Script } from "./types";

/** One subtitle: what is said, and when it is on screen, in seconds. */
export interface Cue {
  from: number;
  to: number;
  text: string;
}

/**
 * Subtitles for a film: each spoken line, shown for the length of its shot. `starts` are
 * the film's cuts, one per shot.
 *
 * With `page`, a line is shown as it is lettered on the page instead of as it is spoken.
 * That is for films voiced in another language, whose plan holds the translated lines:
 * Japanese voices then get subtitles in the language the story was written in. A line is
 * matched to the page by its speaker, in order, preferring the panel the shot comes from.
 */
export function subtitleCues(plan: Plan | undefined, starts: number[] | undefined, seconds: number, page?: Script): Cue[] {
  if (!plan || starts?.length !== plan.shots.length) return [];
  const lettered = (page?.panels ?? []).flatMap((panel, index) =>
    panel.dialogue.map((d) => ({ panel: index, speaker: same(d.speaker), text: d.line, used: false })),
  );
  return plan.shots.flatMap((shot, index) => {
    const spoken = shot.line?.text.trim();
    if (!spoken) return [];
    const mine = lettered.filter((l) => !l.used && l.speaker === same(shot.line!.speaker));
    const match = mine.find((l) => l.panel === index) ?? mine[0];
    if (match) match.used = true;
    return [{ from: starts[index], to: starts[index + 1] ?? seconds, text: match?.text.trim() || spoken }];
  });
}

const same = (name: string) => name.trim().toLowerCase();

/** The cue on screen at `time`, if there is one. */
export const cueAt = (cues: Cue[], time: number) => cues.find((cue) => time >= cue.from && time < cue.to);

/**
 * Breaks a subtitle into lines no wider than `fits` allows, at spaces where the text has
 * them and between characters where it does not (Japanese, Chinese). Lines are evened out
 * so the last one is not a single stray word.
 */
export function wrapSubtitle(text: string, fits: (line: string) => boolean): string[] {
  const spaced = /\s/.test(text.trim());
  const words = spaced ? text.trim().split(/\s+/) : [...text.trim()];
  const glue = spaced ? " " : "";
  const greedy = (allowed: (line: string) => boolean) => {
    const lines: string[] = [];
    for (const word of words) {
      const longer = lines.length ? lines[lines.length - 1] + glue + word : word;
      if (lines.length && allowed(longer)) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    return lines;
  };
  let lines = greedy(fits);
  // Tighten the line length for as long as the line count holds, so the lines come out even.
  for (let cap = Math.max(...lines.map((line) => line.length)) - 1; lines.length > 1 && cap > 0; cap--) {
    const tighter = greedy((line) => fits(line) && line.length <= cap);
    if (tighter.length > lines.length) break;
    lines = tighter;
  }
  return lines;
}
