"use client";

import { BookmarkPlus, Check, ImageUp, Plus, Sparkles, X } from "lucide-react";
import { useRef, useState } from "react";
import { designCharacter, editScript, saveToAccount, trackSheet } from "@/lib/client/actions";
import { useAccount } from "@/lib/client/account";
import { fileToDataUrl } from "@/lib/client/image";
import { GEMS } from "@/lib/film";
import type { Project } from "@/lib/types";

const MAX_CAST = 4;

/**
 * The cast: one card per character with a design sheet. The look can be rewritten, a sheet
 * drawn from it, or a photo or drawing uploaded to base the character on. Sheets go to the
 * page and keyframe models as references, so the character stays on-model everywhere.
 */
export function CastEditor({ project }: { project: Project }) {
  const script = project.script!;
  const sheets = project.sheets ?? [];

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
                onChange={(event) =>
                  editScript(project.id, (s) => ({
                    ...s,
                    characters: s.characters.map((c, i) => (i === index ? { ...c, name: event.target.value } : c)),
                  }))
                }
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
              rows={4}
              aria-label={`How ${character.name} looks`}
              placeholder="Age, build, hair, eyes, outfit, one distinguishing feature"
              onChange={(event) =>
                editScript(project.id, (s) => ({
                  ...s,
                  characters: s.characters.map((c, i) => (i === index ? { ...c, look: event.target.value } : c)),
                }))
              }
              className="w-full flex-1 resize-none bg-transparent text-sm leading-snug text-fog outline-none focus:text-paper"
            />
          </div>
          </div>
          <label className="mt-2.5 flex items-center gap-2 border-t border-ash pt-2 text-xs text-fog">
            <span className="shrink-0 uppercase tracking-wider">Voice</span>
            <input
              value={character.voice ?? ""}
              maxLength={160}
              aria-label={`How ${character.name} sounds`}
              placeholder="Age, pitch, pace"
              title="Used when the film is voiced. Changing it does not need a redraw."
              onChange={(event) =>
                editScript(project.id, (s) => ({
                  ...s,
                  characters: s.characters.map((c, i) => (i === index ? { ...c, voice: event.target.value } : c)),
                }))
              }
              className="min-w-0 flex-1 bg-transparent text-sm text-fog outline-none placeholder:text-fog/50 focus:text-paper"
            />
          </label>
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
          disabled={busy || character.look.trim().length < 8}
          title={`Draw a design sheet from the description, about ${GEMS.sheet} gems`}
          onClick={() => void designCharacter(project.id, index)}
          className="flex flex-1 items-center justify-center gap-1 rounded-md border border-ash py-1.5 text-xs transition enabled:hover:border-fog disabled:opacity-40"
        >
          <Sparkles className="size-3.5" />
          {sheet?.url ? "Redo" : "Design"}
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
