"use client";

import { ArrowRight, Minus, UserPlus, X, Shuffle, ArrowUpRight, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CharacterDialog } from "./CharacterDialog";
import { Playback } from "./Playback";
import { isSaved, openExample, startProject, wantsSheet, type CastSeed } from "@/lib/client/actions";
import { hasExample } from "@/lib/examples";
import { post } from "@/lib/client/api";
import { ask } from "@/lib/client/confirm";
import { fileToDataUrl } from "@/lib/client/image";
import { outcomes } from "@/lib/outcomes";
import { appearance } from "@/lib/cast";
import { GEMS } from "@/lib/film";
import { forgetCharacter, openProject, removeProject, useStore } from "@/lib/client/store";
import { GALLERY, galleryMedia } from "@/lib/gallery";
import { castable, characterKey, IDEA_MAX, MAX_PAGES, type SavedCharacter } from "@/lib/series";
import { lookFor, useAccount } from "@/lib/client/account";
import { STYLES, type CustomStyle } from "@/lib/styles";
import type { Project } from "@/lib/types";

export function Composer({ recents, preview, mock }: { recents: Project[]; preview?: boolean; mock?: boolean }) {
  // "Make your own" on a shared page arrives here with that page's idea and style filled in.
  const [idea, setIdea] = useState(() => new URLSearchParams(location.search).get("idea")?.slice(0, IDEA_MAX) ?? "");
  const [style, setStyle] = useState<string>(() => {
    const asked = new URLSearchParams(location.search).get("style");
    return STYLES.find((s) => s.id === asked)?.id ?? STYLES[0].id;
  });
  // Characters made here lead the story's cast. Their details live in a dialog, so this
  // screen stays one prompt: `editing` is the character it is open on, or "new".
  const [cast, setCast] = useState<CastSeed[]>([]);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  // One page is one scene. More pages tell a longer story, planned first and written page by page.
  const [pages, setPages] = useState(1);
  // A style of the user's own: a picture, and the art direction read from it.
  const [own, setOwn] = useState<CustomStyle & { image: string }>();
  const [reading, setReading] = useState(false);
  const [styleError, setStyleError] = useState(false);
  const stylePicker = useRef<HTMLInputElement>(null);
  const [choice, setChoice] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null);
  // The box grows with what is written in it, up to a point, then scrolls.
  useEffect(() => {
    const box = input.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = Math.min(box.scrollHeight, 320) + "px";
  }, [idea]);
  // A long telling is written over several lines, so there Enter breaks the line and only
  // Cmd or Ctrl with Enter draws. A short idea is sent with Enter alone.
  const long = idea.length > 200 || idea.includes("\n");
  const example = GALLERY[choice];
  const stats = outcomes(recents);
  // Characters from earlier scenes that have a design sheet can be cast again as they are.
  const { forgotten } = useStore();
  const account = useAccount();
  // Characters saved to the Mage account come first, then ones from this browser's scenes.
  // A sheet from a test-mode scene is a sample picture, so it is only offered again in test mode.
  const saved = castable(recents, account.characters, 12, forgotten).filter(
    (c) => (mock || c.url.startsWith("https://")) && !cast.some((m) => isSaved(m) && m.url === c.url),
  );
  const [describing, setDescribing] = useState<string>();
  // A character made in the Mage app has a portrait but no written look; read one from it before casting.
  async function pick(character: SavedCharacter) {
    let chosen = character;
    if (character.mage && !character.look.trim()) {
      setDescribing(character.mage.id);
      try {
        chosen = { ...character, look: await lookFor(character.mage.id) };
      } catch {
        /* Cast it anyway: the portrait still goes with every draw. */
      } finally {
        setDescribing(undefined);
      }
    }
    setCast((list) => (list.length < 3 ? [...list, chosen] : list));
  }
  const sheets = cast.filter(wantsSheet).length;
  const ready = !preview && !reading && idea.trim().length >= 3 && (style !== "custom" || !!own);
  const pageGems = style === "custom" ? GEMS.edit : GEMS.page;
  // A story drawn in one go also gets a sheet for each character without one: four at most.
  const drawGems = pages * pageGems + (pages > 1 ? 4 - cast.filter(isSaved).length : sheets) * GEMS.sheet;
  // A telling the user split into scenes, chapters or pages asks for that many pages. Otherwise
  // about 700 characters is as much as one page of four to six panels holds.
  const marked = idea.match(/^\s*(scene|chapter|page|part|act)\s+\d+/gim)?.length ?? 0;
  const fits = Math.min(MAX_PAGES, Math.max(2, marked > 1 ? marked : Math.ceil(idea.length / 700)));
  const crowded = pages === 1 && (marked > 1 || idea.length > 900);
  async function readStyle(file: File) {
    setReading(true);
    setStyleError(false);
    try {
      // A style needs less detail than a face, and the picture is kept with the scene in this
      // browser's storage, so it is made small: about 150 KB.
      const image = await fileToDataUrl(file, 640, 0.82);
      const read = await post<CustomStyle>("/api/style", { image });
      setOwn({ ...read, image });
      setStyle("custom");
    } catch {
      setStyleError(true);
    } finally {
      setReading(false);
    }
  }
  function remix() {
    setIdea(example.idea);
    setStyle(example.style);
    input.current?.focus();
    input.current?.select();
  }
  const submit = (review = false) => {
    if (ready) void startProject(idea.trim(), style, review, cast, own, pages);
  };

  return (
    <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pb-16 pt-2 sm:px-8 lg:pt-[5vh]">
      <div className="home-grid">
        <div className="min-w-0">
          <p className="eyebrow">Manga to anime</p>
          <h1 className="home-title mt-2 font-display">
            Write a scene.
            <br />
            <span className="text-[#ff674a]">Watch it move.</span>
          </h1>
          <p className="mt-3 max-w-md text-sm text-paper/75 sm:text-base">
            Draw a page, change any panel, then turn it into a film with voices and sound.
          </p>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
            className="mt-4 rounded-2xl border border-white/20 bg-coal p-3 shadow-xl transition focus-within:border-fog"
          >
            <textarea
              ref={input}
              value={idea}
              onChange={(event) => setIdea(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.key !== "Enter" || event.shiftKey) return;
                if (long ? event.metaKey || event.ctrlKey : true) {
                  event.preventDefault();
                  submit();
                }
              }}
              maxLength={IDEA_MAX}
              rows={2}
              placeholder="Describe a scene or tell a whole story. One line is enough, and every detail you add is kept."
              aria-label="Your scene or story"
              className={`block w-full resize-none overflow-y-auto bg-transparent px-2 pt-2 outline-none placeholder:text-fog/60 ${
                idea.length > 400 ? "text-base leading-relaxed" : "text-lg"
              }`}
            />
            {(long || idea.length > IDEA_MAX * 0.8) && (
              <p className="flex flex-wrap items-center justify-between gap-x-3 px-2 pt-1 text-[11px] text-fog">
                <span>
                  {crowded ? (
                    <>
                      {marked > 1 ? `${marked} scenes is` : "That is"} a lot for one page of 4 to 6 panels.{" "}
                      <button type="button" className="underline hover:text-paper" onClick={() => setPages(fits)}>
                        Tell it in {fits} pages
                      </button>
                    </>
                  ) : (
                    "Enter starts a new line. ⌘ or Ctrl with Enter draws."
                  )}
                </span>
                <span>
                  {idea.length.toLocaleString("en-US")} / {IDEA_MAX.toLocaleString("en-US")}
                </span>
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 px-2 pt-1">
              {cast.map((member, index) => {
                const picture = isSaved(member) ? member.url : member.image;
                return (
                  <span key={index} className="flex items-center gap-1 rounded-full border border-ash py-1 pl-1 pr-2">
                    <button
                      type="button"
                      title="Open their details: role, personality, look, outfit, height and voice"
                      onClick={() => setEditing(index)}
                      className="flex items-center gap-2 text-sm"
                    >
                      {picture ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={picture} alt="" className="size-7 rounded-full object-cover" />
                      ) : (
                        <span className="grid size-7 place-items-center rounded-full bg-ash font-display text-fog">
                          {(member.name.trim() || "?").slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      {member.name.trim() || `Character ${index + 1}`}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${member.name.trim() || "character"}`}
                      onClick={() => setCast(cast.filter((_, i) => i !== index))}
                    >
                      <X className="size-3.5 text-fog" />
                    </button>
                  </span>
                );
              })}
              {cast.length < 3 && (
                <button
                  type="button"
                  title="Describe a character, or put yourself, a pet or your own drawing in the story"
                  onClick={() => setEditing("new")}
                  className="flex items-center gap-1.5 py-1 text-sm text-fog transition hover:text-paper"
                >
                  <UserPlus className="size-4" />
                  Add a character
                </button>
              )}
              <span
                className="ml-auto flex items-center gap-1 text-sm text-fog"
                title="One page is one scene of 4 to 6 panels. More pages tell a longer story: it is planned first, then written page by page, each with its own film."
              >
                Pages
                <button
                  type="button"
                  aria-label="Fewer pages"
                  disabled={pages <= 1}
                  onClick={() => setPages(pages - 1)}
                  className="rounded-full border border-ash p-1 transition enabled:hover:border-fog enabled:hover:text-paper disabled:opacity-40"
                >
                  <Minus className="size-3" />
                </button>
                <output aria-live="polite" className="w-4 text-center text-paper">
                  {pages}
                </output>
                <button
                  type="button"
                  aria-label="More pages"
                  disabled={pages >= MAX_PAGES}
                  onClick={() => setPages(pages + 1)}
                  className="rounded-full border border-ash p-1 transition enabled:hover:border-fog enabled:hover:text-paper disabled:opacity-40"
                >
                  <Plus className="size-3" />
                </button>
              </span>
            </div>
            {saved.length > 0 && cast.length < 3 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 px-2 text-xs text-fog">
                <span>{account.characters.length ? "Your characters" : "From your scenes"}</span>
                {saved.map((character) => (
                  <span key={character.url} className="flex items-center rounded-full border border-ash text-paper/90 transition hover:border-fog">
                    <button
                      type="button"
                      disabled={!!describing}
                      title={
                        character.mage
                          ? `Cast @${character.mage.handle} from your Mage account. Free. ${appearance(character)}`
                          : `Cast ${character.name} again, drawn from the same design sheet. Free. ${appearance(character)}`
                      }
                      onClick={() => void pick(character)}
                      className={`flex items-center gap-1.5 py-0.5 pl-0.5 ${character.mage ? "pr-2" : "pr-1"}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={character.url} alt="" className="size-6 rounded-full object-cover" />
                      {describing && describing === character.mage?.id ? "Reading…" : character.name}
                    </button>
                    {/* One kept in the Mage account is removed there; one from this browser's scenes is only hidden here. */}
                    {!character.mage && (
                      <button
                        type="button"
                        aria-label={`Delete ${character.name} from your characters`}
                        title="Delete this character from the list. The scenes they are in are kept."
                        onClick={() => forgetCharacter(characterKey(character))}
                        className="py-1 pl-0.5 pr-2 text-fog transition hover:text-paper"
                      >
                        <X className="size-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
            {cast.some((member) => !isSaved(member) && member.image) && (
              <p className="mt-1 px-2 text-[11px] text-fog">
                Only add images you have permission to use. Mage and the AI director process them when you start.
              </p>
            )}
            <div className="mt-3 border-t border-white/10 pt-3">
              <div role="radiogroup" aria-label="Art style" className="grid grid-cols-5 items-start gap-2">
                {STYLES.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={style === option.id}
                    aria-label={`${option.plain} (${option.label})`}
                    title={option.hint}
                    onClick={() => setStyle(option.id)}
                    className={`style-card overflow-hidden rounded-lg text-left outline-2 outline-offset-2 transition ${
                      style === option.id ? "outline-seal" : "opacity-80 outline-transparent hover:opacity-100"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/styles/${option.id}.jpg`}
                      alt=""
                      className="aspect-[4/3] w-full rounded-lg object-cover object-[50%_30%]"
                    />
                    <span className="mt-1.5 block text-[13px] font-medium leading-tight text-paper">{option.plain}</span>
                    <span className="block text-[11px] leading-tight text-fog">{option.label}</span>
                  </button>
                ))}
                <div className="relative">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={style === "custom"}
                    aria-label={own ? "Your own style" : "Upload a picture to use its style"}
                    title="Upload any picture drawn the way you want. Its style is read off it, not its subject. Free."
                    disabled={reading}
                    onClick={() => (own ? setStyle("custom") : stylePicker.current?.click())}
                    className={`style-card w-full overflow-hidden rounded-lg text-left outline-2 outline-offset-2 transition ${
                      style === "custom" ? "outline-seal" : "opacity-80 outline-transparent hover:opacity-100"
                    }`}
                  >
                    {own ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={own.image} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />
                    ) : (
                      <span className="grid aspect-[4/3] w-full place-items-center rounded-lg border border-dashed border-fog/60 text-fog">
                        {reading ? <span className="size-2 animate-pulse rounded-full bg-seal" /> : <Plus className="size-5" />}
                      </span>
                    )}
                    <span className="mt-1.5 block text-[13px] font-medium leading-tight text-paper">
                      {reading ? "Reading it…" : "Your own"}
                    </span>
                    <span className="block text-[11px] leading-tight text-fog">{own ? "Uploaded" : "Upload a picture"}</span>
                  </button>
                  {own && (
                    <button
                      type="button"
                      aria-label="Remove your style"
                      onClick={() => {
                        setOwn(undefined);
                        if (style === "custom") setStyle(STYLES[0].id);
                      }}
                      className="absolute right-1 top-1 rounded-full bg-ink/80 p-1 text-paper"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>
                <input
                  ref={stylePicker}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void readStyle(file);
                  }}
                />
              </div>
              {style === "custom" && own && (
                <p className="mt-2 text-xs text-fog">
                  <span className="text-paper/80">Read as:</span> {own.page}
                </p>
              )}
              {styleError && (
                <p role="alert" className="mt-2 text-sm text-orange-300">
                  That picture could not be read. Try a JPEG or PNG.
                </p>
              )}
              <div className="mt-3 flex w-full items-center justify-between gap-1">
                <button
                  type="button"
                  disabled={!ready}
                  title="Edit the cast and every panel before anything is drawn"
                  onClick={() => submit(true)}
                  className="rounded-full px-1 py-2.5 text-sm text-paper/80 transition enabled:hover:text-paper disabled:opacity-40"
                >
                  Storyboard first{sheets ? " · " + sheets * GEMS.sheet : ""}
                </button>
                <button
                  type="submit"
                  disabled={!ready}
                  className="flex items-center gap-2 rounded-full bg-seal px-4 py-2.5 text-sm font-semibold text-ink transition enabled:hover:brightness-110 disabled:opacity-40"
                >
                  {pages > 1 ? `Draw ${pages} pages · up to ${drawGems.toLocaleString("en-US")}` : `Draw the page · ${drawGems}`}
                  <ArrowRight className="size-4" />
                </button>
              </div>
            </div>
          </form>

          <div className="mt-2 flex items-center justify-between gap-2 text-xs text-fog">
            <span>
              {preview
                ? "View only · Explore the examples"
                : pages > 1
                  ? "Estimated gems, with a design sheet per character · A page takes 1–2 min"
                  : "Estimated gems · Page in about 1–2 min"}
            </span>
            <button
              className="flex items-center gap-1 hover:text-paper"
              onClick={() => {
                const i = (choice + 1) % GALLERY.length;
                setChoice(i);
                setIdea(GALLERY[i].idea);
                setStyle(GALLERY[i].style);
              }}
            >
              <Shuffle size={13} /> Try an idea
            </button>
          </div>
        </div>
        <section className="min-w-0">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="eyebrow">Made with Koma</p>
            <a href={"/s#g=" + example.slug} className="flex items-center gap-1 text-xs text-fog hover:text-paper">
              Open example <ArrowUpRight size={15} />
            </a>
          </div>
          <Playback key={example.slug} item={{ ...example, ...galleryMedia(example.slug) }} />
          <div className="mt-3 flex items-center justify-between gap-2">
            <h2 className="min-w-0 text-lg font-semibold leading-tight tracking-tight">{example.title}</h2>
            <div className="flex shrink-0 flex-wrap justify-end gap-2">
              {hasExample(example.slug) && (
                <button
                  title="Opens the storyboard, keyframes, shot plan and check behind this film. Costs nothing."
                  className="rounded-full bg-paper px-3 py-2 text-xs font-medium text-ink transition hover:brightness-110"
                  onClick={() => openExample(example.slug)}
                >
                  See how it was made
                </button>
              )}
              <button
                className="rounded-full border border-white/20 px-3 py-2 text-xs transition hover:border-paper"
                onClick={remix}
              >
                Remix this scene
              </button>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-5 gap-2">
            {GALLERY.map((item, i) => (
              <button
                key={item.slug}
                aria-label={"Preview " + item.title}
                title={item.title}
                aria-pressed={i === choice}
                onClick={() => setChoice(i)}
                className={
                  "overflow-hidden rounded transition " +
                  (i === choice ? "outline-2 outline-offset-2 outline-seal" : "opacity-60 hover:opacity-100")
                }
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={galleryMedia(item.slug).posterUrl} alt="" className="aspect-video w-full object-cover" />
              </button>
            ))}
          </div>
        </section>
      </div>

      {editing !== null && (
        <CharacterDialog
          key={String(editing)}
          initial={editing === "new" ? undefined : cast[editing]}
          onClose={() => setEditing(null)}
          onRemove={editing === "new" ? undefined : () => (setCast(cast.filter((_, i) => i !== editing)), setEditing(null))}
          onSave={(member) => {
            setCast(editing === "new" ? [...cast, member] : cast.map((m, i) => (i === editing ? member : m)));
            setEditing(null);
          }}
        />
      )}

      {recents.length > 0 && (
        <section className="mt-12 animate-rise">
          <h2 className="text-sm font-medium uppercase tracking-[0.2em] text-fog">Your scenes</h2>
          <ul className="mt-4 flex gap-4 overflow-x-auto pb-2">
            {recents.map((project) => {
              const busy =
                project.preparingCast ||
                (!project.script && !project.error) ||
                project.sheets?.some((s) => s?.status === "pending") ||
                project.versions.some((v) => v.status === "pending") ||
                Object.values(project.films).some((f) => f.status === "pending" || !!f.repaint);
              const page = [...project.versions].reverse().find((v) => v.url);
              return (
                <li key={project.id} className="group relative w-28 shrink-0">
                  <button type="button" onClick={() => openProject(project.id)} className="block w-full text-left">
                    <span className="tone block aspect-[2/3] overflow-hidden rounded-md bg-paper">
                      {page?.url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={page.url} alt="" className="size-full object-cover" loading="lazy" />
                      )}
                    </span>
                    <span className="mt-2 line-clamp-2 block text-xs text-fog group-hover:text-paper">
                      {busy && <b className="block text-seal">In progress</b>}
                      {project.series && <b className="block font-medium text-paper/80">Page {project.series.page}</b>}
                      {project.script?.title ?? project.idea}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label="Remove scene"
                    disabled={busy}
                    onClick={() => {
                      void ask({
                        title: "Remove this scene?",
                        body: `Its storyboard, pages and saved takes are removed from this browser${
                          account.connected ? " and your account" : ""
                        }. This cannot be undone.`,
                        confirm: "Remove",
                        danger: true,
                      }).then((go) => go && removeProject(project.id));
                    }}
                    className="absolute right-1 top-1 rounded-full bg-ink/80 p-1 text-paper sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <X className="size-3" />
                  </button>
                </li>
              );
            })}
          </ul>
          {stats.median !== null && (
            <details className="mt-4 max-w-2xl text-sm text-fog">
              <summary>Studio stats · this browser only</summary>
              <dl className="my-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ["Median to first page", stats.median + "s"],
                  ["First renders kept", stats.firstKept + " / " + stats.first],
                  ["Edits confirmed", stats.confirmed + " / " + stats.reviewed],
                  ["Gems per kept take", stats.perFilm?.toLocaleString() ?? "—"],
                ].map(([name, value]) => (
                  <div key={name}>
                    <dt className="text-xs">{name}</dt>
                    <dd className="text-xl text-paper">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs">
                Includes review time and completed jobs in these scenes. Keep marks a favorite. Edit results come from your
                answers. Costs require a reported price for every completed job. Examples and mock jobs are excluded.
              </p>
            </details>
          )}
        </section>
      )}
    </main>
  );
}
