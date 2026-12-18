"use client";

import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { editScript } from "@/lib/client/actions";
import type { Project, Script } from "@/lib/types";

type Panel = Script["panels"][number];

const field =
  "min-w-0 rounded-md border border-transparent bg-ink/60 px-2.5 py-1.5 text-sm outline-none transition placeholder:text-fog/50 hover:border-ash focus:border-fog";

/**
 * The storyboard, editable: every panel's framing, action, dialogue and movement.
 * Editing costs nothing; the page is only redrawn when the user asks.
 */
export function StoryboardEditor({ project }: { project: Project }) {
  const script = project.script!;
  // On a phone every panel starts as a few readable lines and opens when tapped, so the
  // storyboard is a page to read before it is a form to fill. Wider screens start open.
  const [open, setOpen] = useState<Set<number>>(() =>
    typeof window !== "undefined" && window.matchMedia?.("(min-width: 640px)").matches
      ? new Set(script.panels.map((_, i) => i))
      : new Set(),
  );
  const toggle = (index: number) =>
    setOpen((old) => {
      const next = new Set(old);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  const setPanels = (change: (panels: Panel[]) => Panel[]) =>
    editScript(project.id, (s) => ({ ...s, panels: change(s.panels) }));
  const setPanel = (index: number, change: Partial<Panel>) =>
    setPanels((panels) => panels.map((p, i) => (i === index ? { ...p, ...change } : p)));
  const move = (index: number, by: number) =>
    setPanels((panels) => {
      const next = [...panels];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });

  return (
    <ol className="space-y-3">
      {script.panels.map((panel, index) => (
        <li key={index} className="grid grid-cols-[2rem_minmax(0,1fr)] rounded-xl border border-ash bg-coal p-3">
          {!open.has(index) ? (
            <button
              type="button"
              aria-expanded={false}
              aria-label={`Edit panel ${index + 1}`}
              onClick={() => toggle(index)}
              className="col-span-2 grid grid-cols-[2rem_minmax(0,1fr)_auto] items-start gap-x-0 text-left"
            >
              <span className="font-display text-2xl leading-none text-fog">{index + 1}</span>
              <span className="min-w-0">
                <span className="block truncate text-xs uppercase tracking-wider text-fog">{panel.shot}</span>
                <span className="mt-1 line-clamp-2 text-sm">{panel.description || "Nothing drawn yet"}</span>
                {panel.dialogue.map((line, i) => (
                  <span key={i} className="mt-1 block truncate text-sm text-fog">
                    {line.speaker} · “{line.line}”
                  </span>
                ))}
              </span>
              <ChevronDown className="ml-2 size-4 text-fog" />
            </button>
          ) : (
            <>
          <div className="flex flex-col items-start gap-1.5">
            <button
              type="button"
              aria-expanded
              aria-label={`Collapse panel ${index + 1}`}
              onClick={() => toggle(index)}
              className="flex items-center font-display text-2xl leading-none text-fog transition hover:text-paper"
            >
              {index + 1}
              <ChevronUp className="size-3.5" />
            </button>
            <button type="button" aria-label="Move panel up" disabled={index === 0} onClick={() => move(index, -1)} className="text-fog transition enabled:hover:text-paper disabled:opacity-25">
              <ArrowUp className="size-4" />
            </button>
            <button type="button" aria-label="Move panel down" disabled={index === script.panels.length - 1} onClick={() => move(index, 1)} className="text-fog transition enabled:hover:text-paper disabled:opacity-25">
              <ArrowDown className="size-4" />
            </button>
            <button type="button" aria-label="Delete panel" disabled={script.panels.length <= 3} onClick={() => setPanels((panels) => panels.filter((_, i) => i !== index))} className="text-fog transition enabled:hover:text-seal disabled:opacity-25">
              <Trash2 className="size-4" />
            </button>
          </div>
          <div className="space-y-1.5">
            <input
              value={panel.shot}
              maxLength={160}
              aria-label={`Panel ${index + 1} framing`}
              placeholder="Framing, like “low-angle close-up”"
              onChange={(event) => setPanel(index, { shot: event.target.value })}
              className={`${field} w-full text-xs uppercase tracking-wider text-fog`}
            />
            <textarea
              value={panel.description}
              maxLength={900}
              rows={2}
              aria-label={`Panel ${index + 1} description`}
              placeholder="What is drawn in this panel"
              onChange={(event) => setPanel(index, { description: event.target.value })}
              className={`${field} w-full resize-y`}
            />
            {panel.dialogue.map((line, i) => (
              <div key={i} className="flex gap-1.5">
                <input
                  value={line.speaker}
                  maxLength={40}
                  aria-label="Speaker"
                  placeholder="Who"
                  onChange={(event) =>
                    setPanel(index, { dialogue: panel.dialogue.map((d, j) => (j === i ? { ...d, speaker: event.target.value } : d)) })
                  }
                  className={`${field} w-28 shrink-0`}
                />
                <input
                  value={line.line}
                  maxLength={200}
                  aria-label="Line"
                  placeholder="What they say"
                  onChange={(event) =>
                    setPanel(index, { dialogue: panel.dialogue.map((d, j) => (j === i ? { ...d, line: event.target.value } : d)) })
                  }
                  className={`${field} flex-1`}
                />
                <button type="button" aria-label="Remove line" onClick={() => setPanel(index, { dialogue: panel.dialogue.filter((_, j) => j !== i) })} className="px-1 text-fog transition hover:text-seal">
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {panel.dialogue.length < 2 && (
                <button
                  type="button"
                  onClick={() => setPanel(index, { dialogue: [...panel.dialogue, { speaker: script.characters[0]?.name ?? "", line: "" }] })}
                  className="flex items-center gap-1 text-xs text-fog transition hover:text-paper"
                >
                  <Plus className="size-3.5" />
                  Dialogue
                </button>
              )}
              <label className="flex min-w-0 flex-1 items-center gap-2 text-xs text-fog">
                <span className="shrink-0">In the film</span>
                <input
                  value={panel.motion}
                  maxLength={500}
                  placeholder="How this shot moves"
                  onChange={(event) => setPanel(index, { motion: event.target.value })}
                  className={`${field} flex-1 text-xs`}
                />
              </label>
            </div>
          </div>
            </>
          )}
        </li>
      ))}
      {script.panels.length < 6 && (
        <li>
          <button
            type="button"
            onClick={() => {
              setOpen((old) => new Set(old).add(script.panels.length));
              setPanels((panels) => [...panels, { shot: "medium shot", description: "", dialogue: [], sfx: null, motion: "" }]);
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-ash py-3 text-sm text-fog transition hover:border-fog hover:text-paper"
          >
            <Plus className="size-4" />
            Add a panel
          </button>
        </li>
      )}
    </ol>
  );
}
