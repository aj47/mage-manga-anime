"use client";

import { ArrowRight, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { continueStory, suggestNext } from "@/lib/client/actions";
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
  // The director suggests where the story could go, from the last page of the story only:
  // an earlier page already has its next one.
  const suggest = !planned && (project.series?.page ?? 1) === last;
  const [asking, setAsking] = useState(false);
  // Asked again for each version of the page: after a redraw or an edit the story goes on
  // from what is drawn now.
  const versionId = project.currentVersionId;
  useEffect(() => {
    if (suggest) void suggestNext(project.id);
  }, [project.id, versionId, suggest]);
  const ideas = suggest ? project.ideas?.[versionId ?? ""] : [];
  return (
    <section aria-label="Continue with this cast" className="mt-4 rounded-xl border border-ash p-3 text-sm">
      <h2 className="text-fog">Keep going with {cast.map((c) => c.name).join(", ")}</h2>
      {ideas === undefined ? (
        <p className="mt-2 flex items-center gap-2 text-xs text-fog">
          <span className="size-1.5 animate-pulse rounded-full bg-seal" /> The director is thinking of what could happen next
        </p>
      ) : (
        ideas.length > 0 && (
          <div className="mt-2">
            <p className="flex items-center justify-between gap-2 text-xs text-fog">
              What could happen next. Pick one to edit, or write your own.
              <button
                type="button"
                disabled={asking}
                title="Ask the director for three different ideas. Free."
                onClick={async () => {
                  setAsking(true);
                  await suggestNext(project.id, true);
                  setAsking(false);
                }}
                className="flex shrink-0 items-center gap-1 transition enabled:hover:text-paper disabled:opacity-50"
              >
                <RefreshCw className={`size-3 ${asking ? "animate-spin" : ""}`} /> Other ideas
              </button>
            </p>
            <ul className="mt-1.5 grid gap-1.5">
              {ideas.map((suggestion) => (
                <li key={suggestion}>
                  <button
                    type="button"
                    aria-pressed={idea === suggestion}
                    onClick={() => setIdea(suggestion)}
                    className={`w-full rounded-lg border bg-coal px-3 py-2 text-left leading-snug transition ${
                      idea === suggestion ? "border-paper text-paper" : "border-ash text-paper/85 hover:border-fog"
                    }`}
                  >
                    {suggestion}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      )}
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
