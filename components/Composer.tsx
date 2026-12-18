"use client";

import { ArrowRight, ImageUp, Play, X } from "lucide-react";
import { useRef, useState } from "react";
import { startProject, type CastSeed } from "@/lib/client/actions";
import { fileToDataUrl } from "@/lib/client/image";
import { GEMS } from "@/lib/film";
import { openProject, removeProject } from "@/lib/client/store";
import { GALLERY, galleryMedia } from "@/lib/gallery";
import { STYLES } from "@/lib/styles";
import type { Project } from "@/lib/types";

const EXAMPLES = [
  "A courier girl outruns a storm spirit across neon rooftops to deliver one last letter.",
  "An old swordsman teaches his cocky apprentice a lesson using only a wooden spoon.",
  "A shy robot barista serves its very first customer on a rainy night.",
];

export function Composer({ recents }: { recents: Project[] }) {
  // "Make your own" on a shared page arrives here with that page's idea and style filled in.
  const [idea, setIdea] = useState(() => new URLSearchParams(location.search).get("idea")?.slice(0, 600) ?? "");
  const [style, setStyle] = useState<string>(() => {
    const asked = new URLSearchParams(location.search).get("style");
    return STYLES.find((s) => s.id === asked)?.id ?? STYLES[0].id;
  });
  // Characters added here are drawn from the user's own pictures and lead the story's cast.
  const [cast, setCast] = useState<CastSeed[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const ready = idea.trim().length >= 3;
  const submit = (review = false) => {
    if (ready) void startProject(idea.trim(), style, review, cast);
  };

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-5 pb-20 pt-6 sm:px-8">
      <p className="animate-rise text-sm font-medium uppercase tracking-[0.2em] text-seal">Manga page to anime film</p>
      <h1 className="mt-4 animate-rise font-display text-6xl uppercase leading-[0.95] sm:text-8xl">
        Write a scene.
        <br />
        Watch it move.
      </h1>
      <p className="mt-6 max-w-xl animate-rise text-lg text-fog">
        Koma draws your idea as a manga page, then animates that page into a short anime film with voices and sound.
      </p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="mt-9 animate-rise rounded-2xl border border-ash bg-coal p-3 transition focus-within:border-fog"
      >
        <textarea
          autoFocus
          value={idea}
          onChange={(event) => setIdea(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              submit();
            }
          }}
          maxLength={600}
          rows={3}
          placeholder="Describe a scene in a sentence or two"
          aria-label="Your scene"
          className="block w-full resize-none bg-transparent px-2 pt-2 text-lg outline-none placeholder:text-fog/60"
        />
        <div className="flex flex-wrap items-center gap-2 px-2 pt-1">
          {cast.map((member, index) => (
            <span key={index} className="flex items-center gap-2 rounded-full border border-ash py-1 pl-1 pr-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={member.image} alt="" className="size-7 rounded-full object-cover" />
              <input
                value={member.name}
                maxLength={40}
                placeholder="Name"
                aria-label="Character name"
                onChange={(event) => setCast(cast.map((m, i) => (i === index ? { ...m, name: event.target.value } : m)))}
                className="w-24 bg-transparent text-sm outline-none placeholder:text-fog/60"
              />
              <button type="button" aria-label="Remove character" onClick={() => setCast(cast.filter((_, i) => i !== index))}>
                <X className="size-3.5 text-fog" />
              </button>
            </span>
          ))}
          {cast.length < 3 && (
            <button
              type="button"
              title={`Put yourself, a pet or your own character in the story, about ${GEMS.sheet} gems each`}
              onClick={() => picker.current?.click()}
              className="flex items-center gap-1.5 py-1 text-sm text-fog transition hover:text-paper"
            >
              <ImageUp className="size-4" />
              Add a character from a picture
            </button>
          )}
          <input
            ref={picker}
            type="file"
            accept="image/*"
            hidden
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) setCast([...cast, { name: "", image: await fileToDataUrl(file) }]);
            }}
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div role="radiogroup" aria-label="Art style" className="flex flex-wrap gap-1.5">
            {STYLES.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={style === option.id}
                title={option.hint}
                onClick={() => setStyle(option.id)}
                className={`rounded-full px-3 py-1.5 text-sm transition ${
                  style === option.id ? "bg-paper text-ink" : "text-fog hover:text-paper"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!ready}
              title="Edit the cast and every panel before anything is drawn"
              onClick={() => submit(true)}
              className="rounded-full px-4 py-2.5 text-sm text-fog transition enabled:hover:text-paper disabled:opacity-40"
            >
              Storyboard first
            </button>
            <button
              type="submit"
              disabled={!ready}
              className="flex items-center gap-2 rounded-full bg-seal px-5 py-2.5 font-medium text-white transition enabled:hover:brightness-110 disabled:opacity-40"
            >
              Draw the page
              <ArrowRight className="size-4" />
            </button>
          </div>
        </div>
      </form>

      <div className="mt-5 flex animate-rise flex-col gap-2">
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => setIdea(example)}
            className="w-fit text-left text-sm text-fog underline decoration-ash underline-offset-4 transition hover:text-paper hover:decoration-fog"
          >
            {example}
          </button>
        ))}
      </div>

      <section className="mt-14 animate-rise">
        <h2 className="text-sm font-medium uppercase tracking-[0.2em] text-fog">Made with Koma</h2>
        <ul className="mt-4 grid gap-5 sm:grid-cols-2">
          {GALLERY.map((example) => (
            <li key={example.slug}>
              <a href={`/s#g=${example.slug}`} className="group block">
                <span className="relative block aspect-video overflow-hidden rounded-lg bg-coal">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={galleryMedia(example.slug).posterUrl}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={galleryMedia(example.slug).pageUrl}
                    alt=""
                    loading="lazy"
                    className="absolute bottom-2 left-2 w-[18%] rounded-sm shadow-lg ring-1 ring-ink/40"
                  />
                  <span className="absolute bottom-2 right-2 grid size-9 place-items-center rounded-full bg-ink/70 text-paper">
                    <Play className="size-4 fill-current" />
                  </span>
                </span>
                <span className="mt-2.5 block font-medium">{example.title}</span>
                <span className="mt-0.5 line-clamp-1 block text-sm text-fog">“{example.idea}”</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      {recents.length > 0 && (
        <section className="mt-12 animate-rise">
          <h2 className="text-sm font-medium uppercase tracking-[0.2em] text-fog">Your scenes</h2>
          <ul className="mt-4 flex gap-4 overflow-x-auto pb-2">
            {recents.map((project) => {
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
                      {project.script?.title ?? project.idea}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label="Remove scene"
                    onClick={() => removeProject(project.id)}
                    className="absolute right-1 top-1 hidden rounded-full bg-ink/80 p-1 text-paper group-hover:block"
                  >
                    <X className="size-3" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </main>
  );
}
