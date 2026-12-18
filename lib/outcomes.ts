import type { Project } from "./types";

/** Local, explicit decisions about real jobs. Never count gallery views or mock jobs. */
export function outcomes(projects: Project[]) {
  const seconds: number[] = [];
  let kept = 0,
    first = 0,
    firstKept = 0,
    confirmed = 0,
    reviewed = 0,
    gems = 0,
    missing = 0;
  for (const p of projects) {
    if (!p.receipts) continue;
    for (const receipt of Object.values(p.receipts)) {
      if (receipt === null) missing++;
      else gems += receipt;
    }
    const page = p.versions.find((v) => v.readyAt && v.requestId in p.receipts!);
    if (page) seconds.push(Math.round((page.readyAt! - p.createdAt) / 1000));
    for (const f of Object.values(p.films)) {
      const renders = [f, ...(f.history ?? [])].sort((a, b) => a.createdAt - b.createdAt);
      let initial = true;
      for (const film of renders) {
        const takes = film.takes.filter((t) => t.url && t.requestId in p.receipts!);
        if (!takes.length) continue;
        const saved = takes.filter((t) => t.kept);
        if (initial) {
          first++;
          if (saved.length) firstKept++;
          initial = false;
        }
        kept += saved.length;
        for (const t of takes)
          if (t.editConfirmed !== undefined) {
            reviewed++;
            if (t.editConfirmed) confirmed++;
          }
      }
    }
  }
  seconds.sort((a, b) => a - b);
  const mid = Math.floor(seconds.length / 2);
  return {
    median: seconds.length ? Math.round((seconds[mid] + seconds[Math.floor((seconds.length - 1) / 2)]) / 2) : null,
    first,
    firstKept,
    kept,
    confirmed,
    reviewed,
    perFilm: kept && !missing ? Math.round(gems / kept) : null,
  };
}
