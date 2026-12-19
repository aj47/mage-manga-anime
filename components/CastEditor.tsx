"use client";

import { BookmarkPlus, Check, ImageUp, Play, Plus, RefreshCw, Sparkles, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { designCharacter, editScript, keepsFace, sampleLine, sampleVoice, saveToAccount, trackSheet } from "@/lib/client/actions";
import { useAccount } from "@/lib/client/account";
import { useStore, voiceKey } from "@/lib/client/store";
import { appearance } from "@/lib/cast";
import { fileToDataUrl } from "@/lib/client/image";
import { GEMS } from "@/lib/film";
import type { Character, Project } from "@/lib/types";
import { HeightPicker, HINTS } from "./CharacterDialog";

const MAX_CAST = 4;

/**
 * The cast: one card per character with a design sheet. The look and outfit can be rewritten,
 * a sheet drawn from them, or a photo or drawing uploaded to base the character on. Sheets go
 * to the page and keyframe models as references, so the character stays on-model everywhere.
 * Role, personality, voice and height sit under the line: they need no new sheet.
 */
export function CastEditor({ project }: { project: Project }) {
  const script = project.script!;
  const sheets = project.sheets ?? [];
  const change = (index: number, fields: Partial<Character>) =>
    editScript(project.id, (s) => ({ ...s, characters: s.characters.map((c, i) => (i === index ? { ...c, ...fields } : c)) }));
  const line = "min-w-0 flex-1 bg-transparent text-sm text-fog outline-none placeholder:text-fog/50 focus:text-paper";

  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <li className="text-xs text-fog sm:col-span-2">
        Each design or upload costs {GEMS.sheet} gems. Upload only with permission. Mage and the director process your
        picture.
      </li>
      {script.characters.map((character, index) => (
        <li key={index} className="rounded-xl border border-ash bg-coal p-3">
          <div className="flex gap-3">
          <Portrait project={project} index={index} />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex items-center gap-1">
              <input
                value={character.name}
                maxLength={40}
                aria-label="Character name"
                onChange={(event) => change(index, { name: event.target.value })}
                className="min-w-0 flex-1 bg-transparent font-medium outline-none focus:text-white"
              />
              {script.characters.length > 1 && (
                <button
                  type="button"
                  disabled={sheets.some((s) => s?.status === "pending")}
                  aria-label={`Remove ${character.name}`}
                  onClick={() =>
                    editScript(
                      project.id,
                      (s) => ({ ...s, characters: s.characters.filter((_, i) => i !== index) }),
                      (p) => ({ ...p, sheets: (p.sheets ?? []).filter((_, i) => i !== index) }),
                    )
                  }
                  className="text-fog transition hover:text-paper"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            <textarea
              value={character.look}
              maxLength={800}
              rows={3}
              aria-label={`How ${character.name} looks`}
              placeholder={HINTS.look}
              onChange={(event) => change(index, { look: event.target.value })}
              className="w-full flex-1 resize-none bg-transparent text-sm leading-snug text-fog outline-none placeholder:text-fog/50 focus:text-paper"
            />
            <textarea
              value={character.outfit ?? ""}
              maxLength={400}
              rows={2}
              aria-label={`What ${character.name} wears`}
              placeholder={HINTS.outfit}
              title="Change only this and Redo: the sheet is redrawn with the same face."
              onChange={(event) => change(index, { outfit: event.target.value })}
              className="w-full resize-none border-t border-ash/60 bg-transparent pt-1.5 text-sm leading-snug text-fog outline-none placeholder:text-fog/50 focus:text-paper"
            />
          </div>
          </div>
          <div
            className="mt-2.5 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 border-t border-ash pt-2 text-xs text-fog"
            title="These shape the writing and the film. Changing them does not need a redraw of the sheet."
          >
            <label htmlFor={`role-${index}`} className="uppercase tracking-wider">Role</label>
            <input
              id={`role-${index}`}
              value={character.role ?? ""}
              maxLength={200}
              placeholder={HINTS.role}
              onChange={(event) => change(index, { role: event.target.value })}
              className={line}
            />
            <label htmlFor={`personality-${index}`} className="uppercase tracking-wider">Personality</label>
            <input
              id={`personality-${index}`}
              value={character.personality ?? ""}
              maxLength={200}
              placeholder={HINTS.personality}
              onChange={(event) => change(index, { personality: event.target.value })}
              className={line}
            />
            <label htmlFor={`voice-${index}`} className="uppercase tracking-wider">Voice</label>
            <span className="flex min-w-0 flex-wrap items-center gap-1.5">
              <input
                id={`voice-${index}`}
                value={character.voice ?? ""}
                maxLength={160}
                placeholder={HINTS.voice}
                title="Used when the film is voiced. Change it and make a new sample to hear the difference."
                onChange={(event) => change(index, { voice: event.target.value })}
                // Wide enough to read; on a narrow card the sample buttons drop to the next line.
                className={`${line} basis-44`}
              />
              <VoiceSampler project={project} index={index} />
            </span>
            <span className="uppercase tracking-wider">Height</span>
            <HeightPicker value={character.height} name={character.name} onChange={(height) => change(index, { height })} />
          </div>
        </li>
      ))}
      {script.characters.length < MAX_CAST && (
        <li>
          <button
            type="button"
            onClick={() =>
              editScript(project.id, (s) => ({ ...s, characters: [...s.characters, { name: "New character", look: "" }] }))
            }
            className="flex h-full min-h-24 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-ash text-sm text-fog transition hover:border-fog hover:text-paper"
          >
            <Plus className="size-4" />
            Add a character
          </button>
        </li>
      )}
      {sheets.some((sheet) => sheet?.error) && (
        <li className="text-sm text-seal sm:col-span-2">{sheets.find((sheet) => sheet?.error)?.error}</li>
      )}
    </ul>
  );
}

function Portrait({ project, index }: { project: Project; index: number }) {
  const input = useRef<HTMLInputElement>(null);
  const character = project.script!.characters[index];
  const sheet = project.sheets?.[index];
  // A saved example has no design sheets to draw: its media is not on Mage.
  const busy = sheet?.status === "pending" || !!project.example;

  return (
    <div className="w-28 shrink-0">
      <div className="relative aspect-[3/4] overflow-hidden rounded-lg bg-ash">
        {sheet?.url ? (
          <a href={sheet.url} target="_blank" rel="noreferrer" title="Open the full design sheet">
            {/* The sheet is three views side by side; the portrait shows the close-up on its right. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={sheet.url} alt={`${character.name} design sheet`} className="size-full object-cover object-right" />
          </a>
        ) : (
          <span className="grid size-full place-items-center font-display text-4xl text-fog/40">
            {character.name.slice(0, 1).toUpperCase()}
          </span>
        )}
        {busy && <span className="inking absolute inset-0 opacity-30" />}
      </div>
      {sheet?.interrupted && (
        <button className="pt-1 text-xs underline" onClick={() => void trackSheet(project.id, index, sheet.requestId)}>
          Resume design
        </button>
      )}
      <div className="mt-1.5 flex gap-1">
        <button
          type="button"
          disabled={busy || appearance(character).length < 8}
          title={
            keepsFace(project, index)
              ? `Only the outfit changed, so the face is kept and they are dressed again. About ${GEMS.sheet} gems`
              : `Draw a design sheet from the look and outfit, about ${GEMS.sheet} gems`
          }
          onClick={() => void designCharacter(project.id, index)}
          className="flex flex-1 items-center justify-center gap-1 rounded-md border border-ash py-1.5 text-xs transition enabled:hover:border-fog disabled:opacity-40"
        >
          <Sparkles className="size-3.5" />
          {keepsFace(project, index) ? "Redress" : sheet?.url ? "Redo" : "Design"}
        </button>
        <button
          type="button"
          disabled={busy}
          title={`Base this character on a photo or drawing, about ${GEMS.sheet} gems`}
          onClick={() => input.current?.click()}
          className="flex flex-1 items-center justify-center gap-1 rounded-md border border-ash py-1.5 text-xs transition enabled:hover:border-fog disabled:opacity-40"
        >
          <ImageUp className="size-3.5" />
          Upload
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void designCharacter(project.id, index, await fileToDataUrl(file));
          }}
        />
      </div>
      <SaveToMage project={project} index={index} />
    </div>
  );
}

/**
 * Hears a character before a film is made: a five-second sample of them saying one of their
 * lines, from the description beside it. The sample belongs to that wording, so editing the
 * voice asks for a new one. Films are given the same clip, so the character sounds like it.
 */
function VoiceSampler({ project, index }: { project: Project; index: number }) {
  const { voices } = useStore();
  const character = project.script!.characters[index];
  const voice = character.voice?.trim() ?? "";
  const sample = voice ? voices?.[voiceKey(character.name, voice)] : undefined;
  const player = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  // A sample left playing stops when the card goes away or the voice it belongs to changes.
  useEffect(
    () => () => {
      player.current?.pause();
      player.current = null;
      setPlaying(false);
    },
    [sample?.url],
  );
  const toggle = () => {
    if (playing) {
      player.current?.pause();
      return setPlaying(false);
    }
    if (!sample?.url) return;
    const audio = new Audio(sample.url);
    player.current = audio;
    audio.onended = audio.onerror = () => setPlaying(false);
    setPlaying(true);
    void audio.play().catch(() => setPlaying(false));
  };
  const button = "flex shrink-0 items-center gap-1 rounded-full border border-ash px-2 py-0.5 text-[11px] normal-case tracking-normal text-paper/90 transition enabled:hover:border-fog disabled:opacity-40";
  const busy = sample?.status === "pending";
  const cannot = !!project.example || voice.length < 2 || !character.name.trim();
  if (busy)
    return (
      <span className={`${button} border-transparent text-fog`}>
        <span className="size-1.5 animate-pulse rounded-full bg-seal" /> Making a sample
      </span>
    );
  return (
    <>
      {sample?.url && (
        <button
          type="button"
          onClick={toggle}
          aria-label={`${playing ? "Stop" : "Play"} ${character.name}'s voice sample`}
          title={`“${sample.line}”${sample.handle ? " · Films voice this character from this clip." : " · A guide only: this clip could not be saved for films."}`}
          className={`${button} ${playing ? "border-paper" : ""}`}
        >
          {playing ? <Square className="size-2.5" fill="currentColor" /> : <Play className="size-2.5" fill="currentColor" />}
          {playing ? "Stop" : "Play"}
        </button>
      )}
      <button
        type="button"
        disabled={cannot}
        onClick={() => void sampleVoice(project.id, index)}
        aria-label={`${sample?.url ? "Make another" : "Make a"} voice sample for ${character.name}`}
        title={
          sample?.status === "failed"
            ? sample.error
            : `Five seconds of ${character.name || "this character"} saying “${sampleLine(project.script!, character.name)}”, from this description. About ${GEMS.voice} gems. Films then use the same voice.`
        }
        className={`${button} ${sample?.status === "failed" ? "border-seal/60" : ""}`}
      >
        {sample?.url ? <RefreshCw className="size-2.5" /> : <Play className="size-2.5" />}
        {sample?.url ? "Another" : sample?.status === "failed" ? "Try again" : `Sample · ${GEMS.voice}`}
      </button>
    </>
  );
}

/** Keeps a designed character in the person's Mage account, to cast in any later scene. */
function SaveToMage({ project, index }: { project: Project; index: number }) {
  const account = useAccount();
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  const sheet = project.sheets?.[index];
  if (sheet?.mage)
    return (
      <p className="mt-1 truncate text-center text-[11px] text-fog" title="Saved in your Mage account. Its portrait does not expire.">
        <Check className="mr-0.5 inline size-3" />@{sheet.mage.handle}
      </p>
    );
  if (!account.connected || sheet?.status !== "ready" || !sheet.url || project.example) return null;
  return (
    <button
      type="button"
      disabled={state === "saving"}
      title="Save to your Mage account. The portrait is kept for good, so you can cast this character in later scenes. Free."
      onClick={() => {
        setState("saving");
        saveToAccount(project.id, index).then(
          () => setState("idle"),
          () => setState("failed"),
        );
      }}
      className="mt-1 flex w-full items-center justify-center gap-1 rounded-md border border-ash py-1.5 text-xs transition enabled:hover:border-fog disabled:opacity-40"
    >
      <BookmarkPlus className="size-3.5" />
      {state === "saving" ? "Saving…" : state === "failed" ? "Retry save" : "Save to Mage"}
    </button>
  );
}
