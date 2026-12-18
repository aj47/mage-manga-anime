import { getStyle } from "./styles";
import type { Script } from "./types";

function panelLines(script: Script) {
  return script.panels
    .map((p, i) => {
      const speech = p.dialogue.map((d) => ` Speech bubble, ${d.speaker}: "${d.line}"`).join("");
      const sfx = p.sfx ? ` Sound-effect lettering: "${p.sfx}".` : "";
      return `Panel ${i + 1} (${p.shot}): ${p.description}${speech}${sfx}`;
    })
    .join("\n");
}

/** Tells an image model which attached reference is which character's design sheet. */
function sheetNote(designed: string[]) {
  if (!designed.length) return "";
  return `\n\nCharacter design sheets are attached as reference images, in this order: ${designed.map((name, i) => `${i + 1}. ${name}`).join(", ")}. Draw each of these characters exactly as designed on their sheet: face, hair, build and outfit.`;
}

/** A character design sheet, drawn from the written look and optionally from an uploaded picture. */
export function sheetPrompt(name: string, look: string, fromReference: boolean) {
  return `Anime character design sheet for ${name}: ${look}
Three views side by side on a plain white background, left to right: full-body front view, full-body three-quarter view, and a head-and-shoulders close-up with a neutral expression. The same character in all three. Full colour, clean line art, flat cel shading.${
    fromReference
      ? " Base the character on the subject of the reference image: keep their face shape, hairstyle, build and distinguishing features, translated into this anime style."
      : ""
  }
No text, no labels, no background scenery.`;
}

/**
 * One prompt for the whole page, so the image model keeps style and characters coherent.
 * `designed` names the characters whose design sheets are attached, in attachment order.
 */
export function pagePrompt(script: Script, styleId: string, designed: string[] = []) {
  const style = getStyle(styleId);
  return `A complete, professionally drawn manga page: ${style.page}.
Portrait page with exactly ${script.panels.length} panels in a dynamic layout with varied panel sizes and clean white gutters. Reading order is left to right, top to bottom.

Characters, drawn identically in every panel they appear in:
${script.characters.map((c) => `- ${c.name}: ${c.look}`).join("\n")}

Setting: ${script.setting}

${panelLines(script)}

Lettering is in English, in a hand-lettered manga font inside clean white speech bubbles, spelled exactly as written above. Each bubble's tail points at its speaker. No other text, no narration boxes, no page number, no signature, no watermark.${sheetNote(designed)}`;
}

export function editPrompt(instruction: string) {
  return `Edit this manga page: ${instruction.trim()}
Change only what the instruction asks for. Keep the panel layout, every other panel, the character designs, the lettering and the art style exactly as they are.`;
}

/**
 * One panel of the page redrawn as a finished anime frame. A video model animates what it
 * is shown: from inked manga art it slides the drawing around like a cut-out, from a clean
 * cel-shaded frame it animates like anime.
 */
export function keyframePrompt(
  script: Script,
  styleId: string,
  index: number,
  format: "16:9" | "9:16" = "16:9",
  designed: string[] = [],
) {
  const style = getStyle(styleId);
  const panel = script.panels[index];
  const frame =
    format === "9:16"
      ? "A tall vertical frame, full bleed. Recompose the panel for the tall frame, keeping its subject, poses, expressions, characters and outfits."
      : "Widescreen and full bleed. Keep the panel's composition, poses, expressions, characters and outfits.";
  return `This manga page has ${script.panels.length} panels, read left to right, top to bottom. Take panel ${index + 1} (${panel.shot}: ${panel.description}) and redraw only that panel as one finished frame from a high-budget anime: ${style.anime}.
${frame} Draw it the way an anime studio would: clean, even line art, flat cel shading with simple two-tone shadows, a detailed painted background and cinematic lighting. No hatching, no screentone, no speed lines, no ink texture.
No text of any kind: no speech bubbles, no sound effects, no captions, no panel border.
This frame will be animated, so draw states, not moments. Draw what stays true for the whole shot: the place, the light, the weather in the air, the characters in their pose, and lasting conditions such as wet hair, soaked clothes, a flushed face or dirt on skin. Leave out every individual thing that is mid-motion or would move a moment later, because anything drawn here stays frozen in the film:
- on characters: no water droplets or streaks on skin, no tears, sweat beads, drool or blood drips. Show wet skin as an even sheen instead.
- around them: no splashes or spray, no flying debris, sparks or shattering glass, no dust or smoke puffs, no impact flashes, no motion blur, no objects hanging in mid-air.
The animators add all of those. Falling rain or snow in the air, clouds, glow and lit signs stay.
Character colours:
${script.characters.map((c) => `- ${c.name}: ${c.look}`).join("\n")}${
    designed.length
      ? `\n\nThe first image is the manga page. The images after it are character design sheets, in this order: ${designed.join(", ")}. Match their colours and designs.`
      : ""
  }`;
}

/** What separates animation from a still that slides around. Opens every video prompt. */
export function filmOpening(styleId: string, seconds: number, shots: number, language: string) {
  return `A ${seconds}-second anime sequence of ${shots} shots joined by hard cuts: ${getStyle(styleId).anime}.
Hand-drawn 2D cel animation, cel-shaded characters over painted backgrounds. Real character animation: bodies change pose, faces act, hair and clothes follow through.
Each reference image is the key pose of its shot, in order. A shot starts just before its key pose, reaches it, and carries on past it. Anything a reference image shows frozen mid-motion, such as splashes, spray, debris, sparks, smoke, lightning, flying hair or cloth, is in motion in the film: it appears, travels and dissipates. Only solid scenery holds still. Never a still drawing with sliding or scaling layers.
Keep every character's design, colours and outfit exactly as in the reference images. All dialogue is spoken in ${language}. No on-screen text, no subtitles, no panel borders.`;
}

/** Ends a phrase with a full stop, so the parts of a shot never run together. */
const stop = (text: string) => text.trim().replace(/[.!?]*$/, ".");

/** One shot of the plan the director fills in. Code, not the model, turns it into prompt text. */
export interface Shot {
  seconds: number;
  camera: string;
  action: string;
  moving: string;
  line?: { speaker: string; tone: string; text: string } | null;
}

/**
 * Builds the video prompt from a shot plan. Doing this in code keeps the things a model
 * gets wrong out of its hands: the time ranges always add up to the clip length, every
 * shot names its reference image, and the format never drifts.
 */
export function renderShots(opening: string, shots: Shot[], sound: string, seconds: number) {
  const total = shots.reduce((sum, shot) => sum + Math.max(shot.seconds, 0.5), 0);
  let clock = 0;
  const lines = shots.map((shot, index) => {
    const from = clock;
    // Scale the director's timings to the clip, on half-second beats; the last shot takes the rest.
    clock = index === shots.length - 1 ? seconds : Math.round(((clock + (Math.max(shot.seconds, 0.5) / total) * seconds) * 2)) / 2;
    const speech = shot.line?.text ? ` ${shot.line.speaker} says, ${shot.line.tone}: "${shot.line.text}"` : "";
    return `Shot ${index + 1} (${from}s to ${clock}s). Key pose: reference image ${index + 1}. Camera: ${stop(shot.camera)} Action: ${stop(shot.action)} In motion throughout: ${stop(shot.moving)}${speech}`;
  });
  return `${opening}\n\n${lines.join("\n\n")}\n\nSound: ${sound.replace(/\s*No other spoken lines\.?\s*$/i, "")} No other spoken lines.`;
}

/**
 * The plan built from the script alone, with no look at the art. The director normally
 * writes a better one from the page and keyframes; this is the fallback when that fails.
 */
export function filmPrompt(script: Script, styleId: string, seconds: number, language: string) {
  const shots: Shot[] = script.panels.map((p) => ({
    seconds: p.dialogue.length ? 4 : 3,
    camera: `${p.shot}.`,
    action: p.motion,
    moving: "hair, clothes, weather and every effect in frame.",
    line: p.dialogue[0] ? { speaker: p.dialogue[0].speaker, tone: `in ${language}`, text: p.dialogue[0].line } : null,
  }));
  const sound = "Voiced dialogue, fitting sound effects and a short score that builds to the final shot.";
  return renderShots(filmOpening(styleId, seconds, script.panels.length, language), shots, sound, seconds);
}
