/** Compare complete utterances in sequence. Never use the same words twice. */
export function words(text: string) {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[’']/g, "")
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

export interface Speech {
  text: string;
  segments?: { start: number; end: number; text: string }[];
}

export function checkLines(lines: { shot: number; text: string }[], speech: Speech, starts?: number[]) {
  const timed = speech.segments?.length && starts;
  const transcript = timed
    ? speech.segments!.flatMap((s) => words(s.text).map((word) => ({ word, start: s.start, end: s.end })))
    : words(speech.text).map((word) => ({ word, start: 0, end: Infinity }));
  const problems: { shot: number; problem: string }[] = [];
  let cursor = 0;
  for (const { shot, text } of lines) {
    const wanted = words(text);
    if (!wanted.length) continue;
    const from = starts?.[shot - 1] ?? 0,
      to = starts?.[shot] ?? Infinity;
    const pos = transcript.findIndex(
      ({ start, end }, i) =>
        i >= cursor &&
        !(
          i > cursor &&
          /^(not|never|dont|didnt|wont|cant|cannot|isnt|wasnt|shouldnt|wouldnt|no)$/.test(transcript[i - 1].word)
        ) &&
        start < to + 0.35 &&
        end >= from - 0.35 &&
        wanted.every((word, j) => transcript[i + j]?.word === word && transcript[i + j].start < to + 0.35),
    );
    if (pos < 0) problems.push({ shot, problem: "Check the wording or timing of “" + text + "”." });
    else cursor = pos + wanted.length;
  }
  return problems;
}

export function missingLines(lines: string[], transcript: string) {
  const problems = checkLines(
    lines.map((text, i) => ({ shot: i + 1, text })),
    { text: transcript },
  );
  return problems.map((p) => lines[p.shot - 1]);
}
