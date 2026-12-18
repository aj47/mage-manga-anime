/** RGB thumbnails. A persistent change of scene matters more than a one-frame flash. */
export type Sample = { time: number; pixels: Uint8Array };
function diff(a: Uint8Array, b: Uint8Array) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

/** Select one boundary per panel in disjoint windows. Inserts within a panel
 * stay attached to it. Fall back to the plan if a cut is weak or ambiguous. */
export function cutMap(samples: Sample[], planned: number[], seconds: number, refs: (Uint8Array | undefined)[] = []) {
  let approximate = false;
  const starts = planned.map((target, i) => {
    if (!i) return 0;
    const left = target - Math.min(1.4, (target - planned[i - 1]) * 0.45);
    const right = target + Math.min(1.4, ((planned[i + 1] ?? seconds) - target) * 0.45);
    const candidates = [];
    for (let j = 2; j < samples.length - 1; j++) {
      const { time, pixels } = samples[j];
      if (time < left || time > right) continue;
      const prev = samples[j - 1].pixels;
      const d = diff(prev, pixels);
      const near = diff(samples[j - 2].pixels, prev) + diff(pixels, samples[j + 1].pixels);
      const persistent = diff(samples[j - 2].pixels, samples[j + 1].pixels);
      const before = refs[i - 1],
        after = refs[i];
      const match =
        before && after ? diff(before, pixels) + diff(after, prev) - diff(before, prev) - diff(after, pixels) : 0;
      const score = Math.min(d, persistent) - 0.28 * near - 4 * Math.abs(target - time) + 0.14 * match;
      candidates.push({ time, score });
    }
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (
      !best ||
      best.score < 9 ||
      candidates.some((c) => Math.abs(c.time - best.time) > 0.2 && c.score > best.score * 0.86)
    ) {
      approximate = true;
      return target;
    }
    // During a snap zoom the largest change can be the final crop. Use the
    // first strong transition in the same short burst.
    return Math.min(
      ...candidates.filter((c) => best.time - c.time <= 0.18 && c.score >= 0.72 * best.score).map((c) => c.time),
    );
  });
  return { starts, approximate };
}

export function stripTimes(from: number, to: number) {
  const pad = Math.min(0.32, (to - from) * 0.22);
  return Array.from({ length: 4 }, (_, i) => from + pad + (i * (to - from - 2 * pad)) / 3);
}

export async function matchCuts(
  planned: number[],
  duration: number,
  refs: (Uint8Array | undefined)[],
  sample: (time: number) => Promise<Uint8Array>,
) {
  // 12 Hz brackets each change within two 24 fps frames. Probe the midpoint
  // as well to recover the cut to the nearest source frame.
  const samples: Sample[] = [];
  for (let n = 0; n / 12 < duration - 0.01; n++) {
    const time = n / 12;
    if (!planned.slice(1).some((t) => Math.abs(time - t) <= 1.6)) continue;

    samples.push({ time, pixels: await sample(time) });
  }
  const map = cutMap(samples, planned, duration, refs);
  for (let i = 1; i < map.starts.length; i++) {
    const t = map.starts[i];
    const j = samples.findIndex((s) => s.time === t);
    if (j < 2 || !samples[j + 1]) continue;
    const mid = t - 1 / 24;

    const fine = cutMap(
      [...samples.slice(j - 2, j), { time: mid, pixels: await sample(mid) }, ...samples.slice(j, j + 2)],
      [0, t],
      duration,
      [refs[i - 1], refs[i]],
    );
    if (!fine.approximate) map.starts[i] = fine.starts[1];
  }
  return map;
}
