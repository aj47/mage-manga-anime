"use client";

import { ArrowRight, Minus, UserPlus, X, Shuffle, Plus, Check, Gem, Clapperboard, Clock3 } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CharacterDialog } from "./CharacterDialog";
import { Backdrop, Gallery, Screening, Spotlight } from "./SceneGallery";
import { isSaved, startProject, wantsSheet, type CastSeed } from "@/lib/client/actions";
import { post } from "@/lib/client/api";
import { SceneLibrary } from "./SceneLibrary";
import { fileToDataUrl } from "@/lib/client/image";
import { appearance } from "@/lib/cast";
import { GEMS } from "@/lib/film";
import { forgetCharacter, useStore } from "@/lib/client/store";
import { GALLERY } from "@/lib/gallery";
import { castable, characterKey, IDEA_MAX, MAX_PAGES, type SavedCharacter } from "@/lib/series";
import { lookFor, useAccount } from "@/lib/client/account";
import { STYLES, type CustomStyle } from "@/lib/styles";
import type { Project } from "@/lib/types";

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribeMotion(listener: () => void) {
  const query = window.matchMedia(motionQuery);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

export function Composer({
  recents,
  preview,
  mock,
  library,
  onCreate,
  onConnect,
}: {
  recents: Project[];
  /** A guest on a deployment where generating needs the person's own Mage key. */
  preview?: boolean;
  mock?: boolean;
  library: boolean;
  onCreate: () => void;
  onConnect?: () => void;
}) {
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
  const [screening, setScreening] = useState(false);
  const reduced = useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia(motionQuery).matches,
    () => true,
  );
  const [motionOverride, setMotionOverride] = useState<boolean | undefined>(() => {
    try {
      const choice = sessionStorage.getItem("koma.motion");
      return choice === null ? undefined : choice === "on";
    } catch {
      return undefined;
    }
  });
  const paused = motionOverride === undefined ? reduced : !motionOverride;
  function toggleMotion() {
    setMotionOverride(paused);
    try {
      sessionStorage.setItem("koma.motion", paused ? "on" : "off");
    } catch {
      // Storage is optional. The switch still works for this visit.
    }
  }
  function play(index: number) {
    setChoice(index);
    setScreening(true);
  }
  const input = useRef<HTMLTextAreaElement>(null);
  // The box grows with what is written in it, up to a point, then scrolls.
  useEffect(() => {
    const box = input.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = Math.min(box.scrollHeight, 320) + "px";
  }, [idea, library]);
  // A long telling is written over several lines, so there Enter breaks the line and only
  // Cmd or Ctrl with Enter draws. A short idea is sent with Enter alone.
  const long = idea.length > 200 || idea.includes("\n");
  const example = GALLERY[choice];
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
  const ready = !reading && idea.trim().length >= 3 && (style !== "custom" || !!own);
  const pageGems = style === "custom" ? GEMS.styled : GEMS.page;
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
    setScreening(false);
    setIdea(example.idea);
    setStyle(example.style);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.select();
      input.current?.scrollIntoView({ block: "center" });
    });
  }
  const submit = (review = false) => {
    if (preview) return onConnect?.();
    if (ready) void startProject(idea.trim(), style, review, cast, own, pages);
  };

  // Keep this component mounted so visiting the library preserves an unfinished idea.
  if (library) return <SceneLibrary recents={recents} onCreate={onCreate} />;

  return (
    <main className="home">
      <div className="hero">
        <Backdrop scene={example} paused={paused || screening} />
        <div className="shell hero-inner">
          <div className="intro">
            <p className="eyebrow">Manga to anime</p>
            <h1 className="home-title font-display">
              Write a scene.
              <br />
              <span>Watch it move.</span>
            </h1>
          </div>
          <div className="composer">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
              className="prompt-box"
            >
              <div className="prompt-line">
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
                  placeholder="Describe your scene or tell a whole story…"
                  aria-label="Your scene or story"
                  className={`block w-full resize-none overflow-y-auto bg-transparent outline-none placeholder:text-fog ${
                    idea.length > 400 ? "text-base leading-relaxed" : "text-lg"
                  }`}
                />
                <button
                  className="shuffle"
                  type="button"
                  title="Try an idea"
                  onClick={() => {
                    const i = (choice + 1) % GALLERY.length;
                    setChoice(i);
                    setIdea(GALLERY[i].idea);
                    setStyle(GALLERY[i].style);
                  }}
                >
                  <Shuffle size={15} /> Try an idea
                </button>
              </div>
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
              <div className="flex flex-wrap items-center gap-2 pt-1">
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
                    className="character-add"
                  >
                    <UserPlus className="size-4" />
                    Add a character
                  </button>
                )}
                <span
                  className="page-picker"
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
                    <span
                      key={character.url}
                      className="flex items-center rounded-full border border-ash text-paper/90 transition hover:border-fog"
                    >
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
              <div className="style-section">
                <div role="radiogroup" aria-label="Art style" className="grid grid-cols-5 gap-2">
                  {STYLES.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={style === option.id}
                      aria-label={`${option.plain} (${option.label})`}
                      title={option.hint}
                      onClick={() => setStyle(option.id)}
                      className="style-card"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/styles/${option.id}.jpg`} alt="" />
                      <span>
                        {option.plain}
                        <small>{option.label}</small>
                      </span>
                      {style === option.id && <Check className="selected-style" size={16} strokeWidth={3} />}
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
                      className="style-card custom-style"
                    >
                      {own ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={own.image} alt="" />
                      ) : reading ? (
                        <span className="size-2 animate-pulse rounded-full bg-seal" />
                      ) : (
                        <Plus size={19} />
                      )}
                      <span>{reading ? "Reading…" : "Custom"}</span>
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
                <div className="draw-actions">
                  <button
                    type="button"
                    disabled={!ready && !preview}
                    title="Edit the cast and every panel before anything is drawn"
                    onClick={() => submit(true)}
                    className="secondary"
                  >
                    <Clapperboard size={16} /> Storyboard first{sheets ? " · " + sheets * GEMS.sheet : ""}
                  </button>
                  <button type="submit" disabled={!ready && !preview} className="primary">
                    {preview ? "Connect Mage to create" : pages > 1 ? `Draw ${pages} pages` : "Draw the page"}
                    {!preview && (
                      <span className="cost">
                        <Gem size={14} />
                        {pages > 1 && "up to "}
                        {drawGems.toLocaleString("en-US")}
                      </span>
                    )}
                    <ArrowRight className="size-4" />
                  </button>
                </div>
              </div>
            </form>
            <p className="estimate">
              <Clock3 size={13} />
              {preview
                ? "Bring your Mage API key: generations use your own gems · The examples are free to explore"
                : pages > 1
                  ? "Estimated gems, including character sheets · 1–2 min per page"
                  : "About 1–2 min per page · Gem costs are estimates"}
            </p>
          </div>
          <Spotlight
            choice={choice}
            change={setChoice}
            play={() => play(choice)}
            paused={paused}
            toggle={toggleMotion}
          />
        </div>
      </div>
      <Gallery play={play} paused={paused || screening} />
      {screening && <Screening scene={example} close={() => setScreening(false)} remix={remix} />}
      {editing !== null && (
        <CharacterDialog
          key={String(editing)}
          initial={editing === "new" ? undefined : cast[editing]}
          onClose={() => setEditing(null)}
          onRemove={
            editing === "new" ? undefined : () => (setCast(cast.filter((_, i) => i !== editing)), setEditing(null))
          }
          onSave={(member) => {
            setCast(editing === "new" ? [...cast, member] : cast.map((m, i) => (i === editing ? member : m)));
            setEditing(null);
          }}
        />
      )}
    </main>
  );
}
