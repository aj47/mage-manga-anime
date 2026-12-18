import test from "node:test";
import assert from "node:assert/strict";
import { cutMap, stripTimes } from "../lib/cuts";
import { filmSeconds, shotTimes, type Plan } from "../lib/film";
import { checkLines, missingLines } from "../lib/lines";
import { GALLERY } from "../lib/gallery";
import { existsSync } from "node:fs";
import { galleryMedia } from "../lib/gallery";

test("all gallery selectors have matching panels and bundled media", () => {
  for (const item of GALLERY) {
    assert.equal(item.boxes.length, item.starts.length);
    assert.equal(item.starts[0], 0);
    assert(item.starts.every((t, i) => !i || t > item.starts[i - 1]));
    for (const media of Object.values(galleryMedia(item.slug))) assert(existsSync("public" + media));
  }
});

test("all supported clip lengths have positive non-overlapping shots even for skewed weights", () => {
  for (let n = 3; n <= 6; n++) {
    const seconds = filmSeconds(n, "cherry-2-pro");
    const plan = { shots: Array.from({ length: n }, (_, i) => ({ seconds: i === 1 ? 60 : 0.001 })) } as Plan;
    const times = shotTimes(plan, seconds);
    assert.equal(times.at(-1)?.to, seconds);
    for (const [i, { from, to }] of times.entries()) {
      assert.equal(from, times[i - 1]?.to ?? 0);
      assert(to > from);
      assert(stripTimes(from, to).every((t) => from < t && t < to));
    }
  }
});

test("a flash does not displace a real cut and a flat image falls back", () => {
  const samples = Array.from({ length: 120 }, (_, i) => ({
    time: i / 24,
    pixels: new Uint8Array([i === 57 ? 255 : i < 65 ? 20 : 190]),
  }));
  assert.deepEqual(cutMap(samples, [0, 2.5], 5), { starts: [0, 65 / 24], approximate: false });
  assert.equal(cutMap([], [0, 2.5], 5).approximate, true);
});

test("a transcript cannot reuse a word, swap lines, drop a negation or match the wrong time", () => {
  assert.equal(missingLines(["red", "red"], "red").length, 1);
  assert.equal(missingLines(["red", "blue"], "blue red").length, 1);
  assert.equal(missingLines(["red"], "not red").length, 1);
  assert.equal(missingLines(["red blue"], "red and blue").length, 1);
  assert.equal(
    checkLines([{ shot: 1, text: "red" }], { text: "red", segments: [{ start: 5, end: 6, text: "red" }] }, [0, 3]).length,
    1,
  );
  assert.deepEqual(missingLines(["RED!", "blue"], "red blue."), []);
});

test("the market dialogue flags a missing middle call in an otherwise matching transcript", () => {
  const lines = ["Hey! That's my last dumpling!", "Out of the way!", "Fine. Keep it. Bring them back tomorrow."];
  assert.deepEqual(missingLines(lines, lines[0] + " " + lines[2]), [lines[1]]);
});
