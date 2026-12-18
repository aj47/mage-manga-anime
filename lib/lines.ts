const words = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s']/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/**
 * Which of the lines a film was told to speak are missing from its transcript.
 * Speech-to-text mishears names and drops small words, so a line counts as heard when
 * most of its words turn up; a line with none or few of them was not spoken.
 */
export function missingLines(lines: string[], transcript: string) {
  const heard = new Set(words(transcript));
  return lines.filter((line) => {
    const wanted = words(line);
    if (!wanted.length) return false;
    const found = wanted.filter((word) => heard.has(word)).length;
    return found / wanted.length < 0.5;
  });
}
