import { test } from "node:test";
import assert from "node:assert/strict";
import { GALLERY } from "../lib/gallery";
import { panelStarts } from "../lib/film";
import { planFromScript } from "../lib/prompts";
import { cueAt, subtitleCues, wrapSubtitle } from "../lib/subtitles";
import fixture from "../bakeoff/script.json";

const { script } = fixture;

test("each spoken line is a subtitle for the length of its shot", () => {
  const plan = planFromScript(script, "English");
  const starts = panelStarts(plan, 15, plan.shots.length);
  const cues = subtitleCues(plan, starts, 15);
  const spoken = plan.shots.flatMap((shot, i) => (shot.line?.text.trim() ? [i] : []));
  assert.ok(spoken.length > 0);
  assert.equal(cues.length, spoken.length);
  cues.forEach((cue, n) => {
    const shot = spoken[n];
    assert.equal(cue.text, plan.shots[shot].line!.text);
    assert.equal(cue.from, starts[shot]);
    assert.equal(cue.to, starts[shot + 1] ?? 15);
    assert.equal(cueAt(cues, cue.from)?.text, cue.text);
  });
  // No cuts to hang the lines on, no subtitles.
  assert.deepEqual(subtitleCues(plan, starts.slice(1), 15), []);
  assert.deepEqual(subtitleCues(undefined, starts, 15), []);
});

test("a film voiced in another language is subtitled with the page's wording", () => {
  const plan = planFromScript(script, "Japanese");
  const starts = panelStarts(plan, 15, plan.shots.length);
  const original = subtitleCues(plan, starts, 15).map((cue) => cue.text);
  // The director translates the lines, and may move one to a later shot.
  const voiced = { ...plan, shots: plan.shots.map((shot) => ({ ...shot, line: shot.line && { ...shot.line, text: "翻訳された台詞" } })) };
  assert.deepEqual(
    subtitleCues(voiced, starts, 15).map((cue) => cue.text),
    original.map(() => "翻訳された台詞"),
  );
  assert.deepEqual(
    subtitleCues(voiced, starts, 15, script).map((cue) => cue.text),
    original,
  );
  // A line from a speaker the page does not have keeps what is spoken.
  const stranger = { ...voiced, shots: voiced.shots.map((shot) => ({ ...shot, line: shot.line && { ...shot.line, speaker: "Nobody" } })) };
  assert.ok(subtitleCues(stranger, starts, 15, script).every((cue) => cue.text === "翻訳された台詞"));
});

test("long subtitles wrap to even lines, with or without spaces", () => {
  const fits = (line: string) => line.length <= 24;
  assert.deepEqual(wrapSubtitle("Not this letter.", fits), ["Not this letter."]);
  const two = wrapSubtitle("Little runner... the storm takes everything tonight.", fits);
  assert.equal(two.length, 3);
  assert.ok(two.every(fits));
  assert.equal(two.join(" "), "Little runner... the storm takes everything tonight.");
  assert.ok(Math.min(...two.map((l) => l.length)) >= 12, two.join(" | "));
  const japanese = wrapSubtitle("嵐が今夜すべてを奪うぞ小さな走り屋", (line) => line.length <= 10);
  assert.equal(japanese.join(""), "嵐が今夜すべてを奪うぞ小さな走り屋");
  assert.ok(japanese.every((l) => l.length <= 10));
});

test("gallery subtitles are in order, inside the film and never overlap", () => {
  for (const item of GALLERY) {
    assert.ok(item.cues.length > 0, item.slug);
    item.cues.forEach((cue, i) => {
      assert.ok(cue.from < cue.to && cue.to <= 20, item.slug);
      if (i) assert.ok(cue.from >= item.cues[i - 1].to, item.slug);
    });
  }
});
