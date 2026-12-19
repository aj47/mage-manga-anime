import { appearance } from "./cast";
import type { AccountCharacter, Character, Project, Script, Sheet } from "./types";

/** How long an idea may be: a line, or a whole story told in detail. */
export const IDEA_MAX = 6000;
/** How many pages a story can be planned as in one go. */
export const MAX_PAGES = 6;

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

/** A character that can be put in a new scene as it is: everything written about it, and its design sheet. */
export interface SavedCharacter extends Character {
  /** The finished design sheet, and the Mage request that drew it. */
  requestId: string;
  url: string;
  /** Set for a character in the person's Mage account; `url` is then its permanent portrait. */
  mage?: Sheet["mage"];
}

/** What makes two saved characters the same one: the name and what is drawn. */
export const characterKey = (character: Character) => character.name.trim().toLowerCase() + "|" + appearance(character).toLowerCase();

/**
 * Characters from earlier scenes that have a design sheet, newest first, one per name and
 * look. The sheet is what keeps a character on-model, so only those are offered for reuse.
 * `forgotten` holds the keys of characters the user no longer wants offered.
 */
export function savedCharacters(projects: Project[], limit = 8, forgotten: string[] = []): SavedCharacter[] {
  const seen = new Set<string>(forgotten);
  const found: SavedCharacter[] = [];
  for (const project of [...projects].sort((a, b) => b.createdAt - a.createdAt)) {
    if (project.example) continue;
    project.script?.characters.forEach((character, index) => {
      const sheet = project.sheets?.[index];
      const key = characterKey(character);
      if (sheet?.status !== "ready" || !sheet.url || seen.has(key)) return;
      seen.add(key);
      found.push({ ...character, requestId: sheet.requestId, url: sheet.mage?.url ?? sheet.url, mage: sheet.mage });
    });
  }
  return found.slice(0, limit);
}

/**
 * A design sheet for each character of `project` that has none, taken from another page of
 * the same story where a character of that name is drawn from the same look and outfit.
 * A sheet designed on one page's storyboard then holds the character on every page.
 */
export function sharedSheets(project: Project, projects: Project[]) {
  const others = seriesPages(projects, project.series?.id).filter((p) => p.id !== project.id);
  if (!project.script || !others.length) return project.sheets;
  let found = false;
  const sheets = project.script.characters.map((character, index) => {
    const own = project.sheets?.[index] ?? null;
    if (own && own.status !== "failed") return own;
    for (const other of others) {
      const at = other.script?.characters.findIndex(
        (c) => c.name.trim().toLowerCase() === character.name.trim().toLowerCase() && appearance(c) === appearance(character),
      );
      const sheet = at === undefined || at < 0 ? undefined : other.sheets?.[at];
      if (sheet?.status === "ready" && sheet.url) {
        found = true;
        return sheet;
      }
    }
    return own;
  });
  return found ? sheets : project.sheets;
}

/**
 * The cast picker on the first screen: characters saved to the Mage account first, since
 * their portraits never expire, then ones from this browser's scenes that are not saved.
 */
export function castable(projects: Project[], account: AccountCharacter[], limit = 12, forgotten: string[] = []): SavedCharacter[] {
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
  const local = savedCharacters(projects, limit, forgotten).filter((c) => !(c.mage && ids.has(c.mage.id)) && !urls.has(c.url));
  return [...saved, ...local].slice(0, limit);
}
