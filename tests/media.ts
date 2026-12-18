import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { matchCuts, stripTimes } from "../lib/cuts";
import { GALLERY } from "../lib/gallery";

// Original planned times, independent of the annotated gallery boundaries.
// Each .rgb file contains five 32×18 RGB24 thumbnails of the original keyframes.
const plans = { market: [0, 2.5, 5.5, 8.5, 11], chase: [0, 2.5, 6, 8.5, 11], quiet: [0, 2.5, 5.5, 8.5, 11.5] };
const bytes = 32 * 18 * 3;
const frame = (data: Buffer, n: number) => data.subarray(n * bytes, (n + 1) * bytes);
async function verify() {
  for (const [key, planned] of Object.entries(plans)) {
    const expected = GALLERY.find((g) => g.slug === key)!.starts;
    const data = execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-i",
      "public/gallery/" + key + "/film.mp4",
      "-vf",
      "scale=32:18",
      "-pix_fmt",
      "rgb24",
      "-f",
      "rawvideo",
      "-",
    ]);
    const duration = data.length / bytes / 24;
    assert(Math.abs(duration - 15) < 0.1);
    const refs = readFileSync("tests/fixtures/" + key + ".rgb");
    assert.equal(refs.length, bytes * 5);
    const map = await matchCuts(
      planned,
      duration,
      planned.map((_, i) => frame(refs, i)),
      async (t) => frame(data, Math.round(t * 24)),
    );
    assert.equal(map.approximate, false);
    const offsets = map.starts.map((t, i) => Math.round((t - expected[i]) * 24));
    console.log(key, "cut offsets (frames)", offsets.slice(1));
    for (const [i, from] of map.starts.entries()) {
      assert(Math.abs(offsets[i]) <= 2);
      for (const time of stripTimes(from, map.starts[i + 1] ?? duration))
        assert(time >= expected[i] && time < (expected[i + 1] ?? duration));
    }
  }
}
void verify();
