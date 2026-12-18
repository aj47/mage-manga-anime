import type { AccountCharacter, Project, Script, Sheet } from "./types";

/** The pages of a series, first to last. */
export function seriesPages(projects: Project[], seriesId: string | undefined) {
  if (!seriesId) return [];
  return projects.filter((p) => p.series?.id === seriesId).sort((a, b) => a.series!.page - b.series!.page);
}

/**
 * What has happened so far, for the director to continue from. The last page is told in
 * full, panel by panel, because the next page picks up where it stops. Earlier pages are
 * one line each, and the oldest are dropped first when the story outgrows `limit`.
 */
export function recap(pages: Script[], limit = 5000) {
  const brief = (script: Script, n: number) => `Page ${n}, "${script.title}": ${script.logline}`;
  const full = (script: Script, n: number) =>
    `${brief(script, n)}\nSetting: ${script.setting}\n${script.panels
      .map((panel, i) => {
        const said = panel.dialogue.map((d) => ` ${d.speaker}: "${d.line}"`).join("");
        return `  Panel ${i + 1}: ${panel.description}${said}`;
      })
      .join("\n")}`;
  if (!pages.length) return "";
  const last = full(pages[pages.length - 1], pages.length).slice(0, limit);
  const earlier: string[] = [];
  let room = limit - last.length;
  for (let i = pages.length - 2; i >= 0; i--) {
    const line = brief(pages[i], i + 1);
    if (line.length + 1 > room) break;
    earlier.unshift(line);
    room -= line.length + 1;
  }
  return [...earlier, last].join("\n");
}

/** A character that can be put in a new scene as it is: its look, voice and design sheet. */
export interface SavedCharacter {
  name: string;
  look: string;
  voice?: string;
  /** The finished design sheet, and the Mage request that drew it. */
  requestId: string;
  url: string;
  /** Set for a character in the person's Mage account; `url` is then its permanent portrait. */
  mage?: Sheet["mage"];
}

/**
 * Characters from earlier scenes that have a design sheet, newest first, one per name and
 * look. The sheet is what keeps a character on-model, so only those are offered for reuse.
 */
export function savedCharacters(projects: Project[], limit = 8): SavedCharacter[] {
  const seen = new Set<string>();
  const found: SavedCharacter[] = [];
  for (const project of [...projects].sort((a, b) => b.createdAt - a.createdAt)) {
    if (project.example) continue;
    project.script?.characters.forEach((character, index) => {
      const sheet = project.sheets?.[index];
      const key = character.name.trim().toLowerCase() + "|" + character.look.trim().toLowerCase();
      if (sheet?.status !== "ready" || !sheet.url || seen.has(key)) return;
      seen.add(key);
      found.push({
        name: character.name,
        look: character.look,
        voice: character.voice,
        requestId: sheet.requestId,
        url: sheet.mage?.url ?? sheet.url,
        mage: sheet.mage,
      });
    });
  }
  return found.slice(0, limit);
}

/**
 * The cast picker on the first screen: characters saved to the Mage account first, since
 * their portraits never expire, then ones from this browser's scenes that are not saved.
 */
export function castable(projects: Project[], account: AccountCharacter[], limit = 12): SavedCharacter[] {
  const saved = account.map(
    (c): SavedCharacter => ({
      name: c.name,
      look: c.look,
      voice: c.voice,
      requestId: "",
      url: c.url,
      mage: { id: c.id, handle: c.handle, url: c.url },
    }),
  );
  const ids = new Set(account.map((c) => c.id));
  const urls = new Set(account.map((c) => c.url));
  const local = savedCharacters(projects).filter((c) => !(c.mage && ids.has(c.mage.id)) && !urls.has(c.url));
  return [...saved, ...local].slice(0, limit);
}
