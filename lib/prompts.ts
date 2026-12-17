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
Hand-drawn 2D cel animation, cel-shaded characters over painted backgrounds. Real character animation: bodies change pose, faces act, hair and clothes follow through, and effects such as rain, lightning, smoke and debris are animated. Never a still drawing with sliding or scaling layers.
The reference images are the keyframes of the shots, in order. Keep every character's design, colours and outfit exactly as in the keyframes. All dialogue is spoken in ${language}. No on-screen text, no subtitles, no panel borders.`;
}

/**
 * Video prompt built from the script alone. The director normally writes a better one
 * after looking at the finished page; this is the fallback when that call fails.
 */
export function filmPrompt(script: Script, styleId: string, seconds: number, language: string) {
  const each = seconds / script.panels.length;
  const shots = script.panels
    .map((p, i) => {
      const speech = p.dialogue.map((d) => ` ${d.speaker} says in ${language}: "${d.line}"`).join("");
      return `Shot ${i + 1} (${(i * each).toFixed(1)}s to ${((i + 1) * each).toFixed(1)}s) opens on reference image ${i + 1}. ${p.shot}: ${p.motion}${speech}`;
    })
    .join("\n");
  return `${filmOpening(styleId, seconds, script.panels.length, language)}

${shots}

Sound: voiced dialogue, fitting sound effects and a short score that builds to the final shot. No other spoken lines.`;
}
