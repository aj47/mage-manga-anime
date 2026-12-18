"use client";

import { ImageUp, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { isSaved, type CastSeed, type NewCharacter } from "@/lib/client/actions";
import { fileToDataUrl } from "@/lib/client/image";
import { appearance } from "@/lib/cast";
import { GEMS } from "@/lib/film";
import { HEIGHTS, type Height } from "@/lib/types";

/** What each field is for, shown as its placeholder. The same wording is used on the cast cards. */
export const HINTS = {
  role: "Who they are in the story and what they want",
  personality: "How they act and talk",
  look: "Body and face: age, build, hair, eyes, one distinguishing feature",
  outfit: "Outfit and props, with their colours",
  voice: "How they sound: age, pitch, pace",
};

/** Short, average or tall. Picking the chosen one again clears it. */
export function HeightPicker({ value, onChange, name }: { value?: Height; onChange: (next?: Height) => void; name: string }) {
  return (
    <span role="radiogroup" aria-label={`How tall ${name} is`} className="flex gap-1">
      {HEIGHTS.map((height) => (
        <button
          key={height}
          type="button"
          role="radio"
          aria-checked={value === height}
          title="How tall they are drawn next to the others"
          onClick={() => onChange(value === height ? undefined : height)}
          className={`rounded-full border px-2.5 py-0.5 text-xs capitalize transition ${
            value === height ? "border-paper text-paper" : "border-ash text-fog hover:border-fog"
          }`}
        >
          {height}
        </button>
      ))}
    </span>
  );
}

const input =
  "mt-1 w-full rounded-lg border border-ash bg-ink px-3 py-2 text-sm outline-none transition placeholder:text-fog/50 focus:border-fog disabled:text-fog";
const label = "block text-xs uppercase tracking-wider text-fog";

const BLANK: NewCharacter = { name: "", look: "", sheet: true };

/**
 * One character's details, in a dialog of its own so the first screen stays a single prompt.
 * Every field is optional: the director writes whatever is left empty. A picture, or a
 * described look with the sheet ticked, is drawn as a design sheet before the story starts.
 */
export function CharacterDialog({
  initial,
  onSave,
  onRemove,
  onClose,
}: {
  initial?: CastSeed;
  onSave: (member: CastSeed) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<CastSeed>(initial ?? BLANK);
  const [loading, setLoading] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const saved = isSaved(draft);
  const image = saved ? draft.url : draft.image;
  const set = (change: Partial<NewCharacter>) => setDraft((old) => ({ ...old, ...change }) as CastSeed);
  const described = appearance(draft).length >= 8;
  const filled =
    !!image || [draft.name, draft.look, draft.outfit, draft.role, draft.personality, draft.voice].some((text) => text?.trim());

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/80 p-4 backdrop-blur-sm"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={initial ? "Edit character" : "Add a character"}
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (filled) onSave(draft);
        }}
        className="w-full max-w-lg animate-rise rounded-2xl border border-ash bg-coal p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl uppercase tracking-wide">{initial ? "Edit character" : "Add a character"}</h2>
            <p className="mt-1 text-sm text-fog">Fill in what you care about. The director writes the rest.</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="p-1 text-fog transition hover:text-paper">
            <X className="size-5" />
          </button>
        </div>

        <div className="mt-4 flex gap-4">
          <div className="w-28 shrink-0">
            <button
              type="button"
              disabled={saved || loading}
              title={saved ? "Drawn from their saved design sheet" : "Base them on a photo or a drawing"}
              onClick={() => picker.current?.click()}
              className="relative grid aspect-[3/4] w-full place-items-center overflow-hidden rounded-lg border border-dashed border-fog/60 text-fog transition enabled:hover:border-paper enabled:hover:text-paper"
            >
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="" className={`size-full object-cover ${saved ? "object-right" : ""}`} />
              ) : (
                <span className="flex flex-col items-center gap-1.5 px-2 text-center text-xs">
                  <ImageUp className="size-5" />
                  {loading ? "Preparing…" : "Add a picture"}
                </span>
              )}
            </button>
            {image && !saved && (
              <button type="button" onClick={() => set({ image: undefined })} className="mt-1.5 w-full text-center text-xs text-fog underline">
                Remove picture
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
                if (!file) return;
                setLoading(true);
                setUploadError(false);
                try {
                  set({ image: await fileToDataUrl(file) });
                } catch {
                  setUploadError(true);
                } finally {
                  setLoading(false);
                }
              }}
            />
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <label className={label}>
              Name
              <input
                autoFocus
                value={draft.name}
                maxLength={40}
                disabled={saved}
                onChange={(event) => set({ name: event.target.value })}
                placeholder="Their name"
                className={`${input} normal-case tracking-normal text-paper`}
              />
            </label>
            <label className={label}>
              Role
              <input
                value={draft.role ?? ""}
                maxLength={200}
                onChange={(event) => set({ role: event.target.value })}
                placeholder={HINTS.role}
                className={`${input} normal-case tracking-normal text-paper`}
              />
            </label>
            <label className={label}>
              Personality
              <input
                value={draft.personality ?? ""}
                maxLength={200}
                onChange={(event) => set({ personality: event.target.value })}
                placeholder={HINTS.personality}
                className={`${input} normal-case tracking-normal text-paper`}
              />
            </label>
          </div>
        </div>
        {uploadError && (
          <p role="alert" className="mt-2 text-sm text-orange-300">
            Try a smaller JPEG or PNG.
          </p>
        )}

        <div className="mt-4 space-y-3 border-t border-ash pt-4">
          <label className={label}>
            Look
            <textarea
              value={draft.look}
              maxLength={800}
              rows={2}
              disabled={saved}
              onChange={(event) => set({ look: event.target.value })}
              placeholder={image && !saved ? "Leave empty to read it from the picture" : HINTS.look}
              className={`${input} resize-none normal-case tracking-normal text-paper`}
            />
          </label>
          <label className={label}>
            Outfit
            <textarea
              value={draft.outfit ?? ""}
              maxLength={400}
              rows={2}
              disabled={saved}
              onChange={(event) => set({ outfit: event.target.value })}
              placeholder={image && !saved ? "Leave empty to keep what they wear in the picture" : HINTS.outfit}
              className={`${input} resize-none normal-case tracking-normal text-paper`}
            />
          </label>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <span className={`${label} flex items-center gap-2`}>
              Height
              <HeightPicker value={draft.height} name={draft.name || "this character"} onChange={(height) => set({ height })} />
            </span>
          </div>
          <label className={label}>
            Voice
            <input
              value={draft.voice ?? ""}
              maxLength={160}
              onChange={(event) => set({ voice: event.target.value })}
              placeholder={HINTS.voice}
              className={`${input} normal-case tracking-normal text-paper`}
            />
          </label>
        </div>

        <p className="mt-4 text-xs text-fog">
          {saved ? (
            "Drawn from their saved design sheet, so the name, look and outfit stay as they are. Free."
          ) : image ? (
            `The picture is drawn as a design sheet, about ${GEMS.sheet} gems. Only use pictures you have permission to use.`
          ) : (
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5 accent-[#ff4a2e]"
                checked={!!draft.sheet && described}
                disabled={!described}
                onChange={(event) => set({ sheet: event.target.checked })}
              />
              <span>
                Draw a design sheet first, about {GEMS.sheet} gems. It keeps them looking the same in every panel and on
                every page.{!described && " Describe their look or outfit to use it."}
              </span>
            </label>
          )}
        </p>

        <div className="mt-5 flex items-center justify-end gap-2">
          {onRemove && (
            <button type="button" onClick={onRemove} className="mr-auto rounded-full px-2 py-2 text-sm text-fog transition hover:text-paper">
              Remove
            </button>
          )}
          <button type="button" onClick={onClose} className="rounded-full px-4 py-2 text-sm text-fog transition hover:text-paper">
            Cancel
          </button>
          <button
            type="submit"
            disabled={!filled || loading}
            className="rounded-full bg-seal px-4 py-2 text-sm font-semibold text-ink transition enabled:hover:brightness-110 disabled:opacity-40"
          >
            {initial ? "Save" : "Add to the cast"}
          </button>
        </div>
      </form>
    </div>
  );
}
