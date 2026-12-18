import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Composer } from "../components/Composer";
import { Workspace } from "../components/Workspace";
import { DEFAULT_FILM_OPTIONS } from "../lib/film";
import { planFromScript } from "../lib/prompts";
import type { Film, Project } from "../lib/types";
import fixture from "../bakeoff/script.json";

test("the composer renders a paired example, five choices and a style-aware remix", () => {
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search: "?style=shojo&idea=example" } });
  const markup = renderToStaticMarkup(createElement(Composer, { recents: [] }));
  assert.match(markup, /gallery\/storm\/film.mp4/);
  assert.match(markup, /gallery\/storm\/page.jpg/);
  assert.equal(markup.match(/aria-label="Preview /g)?.length, 5);
  assert.match(markup, /example<\/textarea>/);
  assert.match(markup, /aria-checked="true" aria-label="Soft and sweet \(Shojo\)"/);
  assert.equal(markup.match(/src="\/styles\/\w+\.jpg"/g)?.length, 4);
  // Four given styles, and a fifth card for a style of the user's own.
  assert.equal(markup.match(/role="radio"/g)?.length, 5);
  assert.match(markup, /Upload a picture to use its style/);
  assert.doesNotMatch(markup, /autoPlay/i);
  // Films play with their sound: a muted player hides the voices the film was made for.
  assert.doesNotMatch(markup, /<video[^>]*\smuted/);
});

test("review, failure and partial success expose the available actions", () => {
  const { script, idea, style } = fixture;
  const plan = planFromScript(script, "English");
  const film: Film = {
    options: DEFAULT_FILM_OPTIONS,
    review: false,
    keyframes: plan.shots.map((_, i) => ({ url: "/mock/frame-" + (i + 1) + ".jpg", requestId: String(i) })),
    plan,
    seconds: 15,
    takes: [],
    chosen: 0,
    status: "review",
    createdAt: 1,
  };
  const project: Project = {
    id: "demo",
    createdAt: 0,
    idea,
    style,
    script,
    currentVersionId: "v1",
    versions: [
      {
        id: "v1",
        requestId: "page",
        createdAt: 1,
        note: "test",
        snapshot: script,
        url: "/gallery/storm/page.jpg",
        status: "ready",
      },
    ],
    films: { v1: film },
  };
  const markup = () => renderToStaticMarkup(createElement(Workspace, { project }));
  assert.match(markup(), /Preview timing/);
  assert.match(markup(), /Compare page dialogue/);
  film.status = "paused";
  assert.match(markup(), /Resume original jobs/);
  film.status = "pending";
  film.takes = [
    { status: "ready", requestId: "a", url: "/gallery/storm/film.mp4" },
    { status: "pending", requestId: "b" },
  ];
  const html = markup();
  assert.match(html, /Download film/);
  assert.match(html, /Download with subtitles/);
  // Every piece can be taken out on its own: frames, shots, the subtitle file, or one zip.
  assert.match(html, /Export · every panel, frame and shot/);
  assert.match(html, /Frame 1/);
  assert.match(html, /Shot 1/);
  assert.match(html, /Subtitles \.srt/);
  assert.match(html, /Everything in one zip/);
  // The cast can be carried into the next page or a new story.
  assert.match(html, /Keep going with /);
  assert.match(html, /Page 2/);
  assert.match(html, /New story, same cast/);
  assert.match(html, /aria-pressed="false"[^>]*>.*?Subtitles/);
  assert.doesNotMatch(html, /<video[^>]*\smuted/);
  assert.match(html, /Download page/);
  assert.match(html, /Rendering…/);
  assert.doesNotMatch(html, /Retake ·/);
});
