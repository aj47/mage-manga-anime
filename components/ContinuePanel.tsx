"use client";

import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { continueStory } from "@/lib/client/actions";
import { useStore } from "@/lib/client/store";
import { IDEA_MAX, seriesPages } from "@/lib/series";
import type { Project } from "@/lib/types";

/**
 * Carries the cast on: the next page of this story, or a new story with the same
 * characters. Their looks, voices, design sheets and the style go with them, and the new
 * page opens on its storyboard, so nothing is drawn or spent until it is approved.
 */
export function ContinuePanel({ project }: { project: Project }) {
  const [idea, setIdea] = useState("");
  const cast = project.script?.characters ?? [];
  const designed = cast.filter((_, i) => project.sheets?.[i]?.status === "ready").length;
  // The next page is added after the last one the story has, whichever page this is.
  const { projects } = useStore();
  const last = Math.max(project.series?.page ?? 1, ...seriesPages(projects, project.series?.id).map((p) => p.series!.page));
  const page = last + 1;
  // A story planned ahead already says what this page holds.
  const planned = project.story?.beats[page - 1];
  return (
    <section aria-label="Continue with this cast" className="mt-4 rounded-xl border border-ash p-3 text-sm">
      <h2 className="text-fog">Keep going with {cast.map((c) => c.name).join(", ")}</h2>
      <form
        className="mt-2 flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void continueStory(project.id, idea, true);
        }}
      >
        <textarea
          value={idea}
          maxLength={IDEA_MAX}
          rows={idea.length > 80 || idea.includes("\n") ? 4 : 1}
          onChange={(event) => setIdea(event.target.value)}
          placeholder={planned ? `Planned: ${planned}` : "What happens next?"}
          title="A line is enough. Add as much detail as you like."
          aria-label="What happens next"
          className="min-w-0 flex-1 basis-56 resize-none rounded-2xl border border-ash bg-coal px-4 py-2 outline-none transition placeholder:text-fog/60 focus:border-fog"
        />
        <button
          type="submit"
          title="The story so far goes to the director, who writes the page that follows it"
          className="flex items-center gap-2 rounded-full bg-paper px-4 py-2 font-medium text-ink transition hover:brightness-110"
        >
          Page {page} <ArrowRight className="size-4" />
        </button>
        <button
          type="button"
          disabled={idea.trim().length < 3}
          title="A separate story with the same characters. Describe it in the box first."
          onClick={() => void continueStory(project.id, idea, false)}
          className="rounded-full border border-ash px-4 py-2 transition enabled:hover:border-fog disabled:opacity-50"
        >
          New story, same cast
        </button>
      </form>
      <p className="mt-2 text-xs text-fog">
        Looks, voices and the art style carry over
        {designed === cast.length
          ? ", and every character is drawn from the same design sheet."
          : designed
            ? `. ${designed} of ${cast.length} characters have a design sheet; the others are redrawn from their description, so add sheets in the cast to hold them steady.`
            : ". No character has a design sheet yet, so they are redrawn from their descriptions; add sheets in the cast to hold them steady."}{" "}
        Opens on the storyboard. Nothing is spent until you draw.
      </p>
    </section>
  );
}
