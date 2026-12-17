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

/** One prompt for the whole page, so the image model keeps style and characters coherent. */
export function pagePrompt(script: Script, styleId: string) {
  const style = getStyle(styleId);
  return `A complete, professionally drawn manga page: ${style.page}.
Portrait page with exactly ${script.panels.length} panels in a dynamic layout with varied panel sizes and clean white gutters. Reading order is left to right, top to bottom.

Characters, drawn identically in every panel they appear in:
${script.characters.map((c) => `- ${c.name}: ${c.look}`).join("\n")}

Setting: ${script.setting}

${panelLines(script)}

Lettering is in English, in a hand-lettered manga font inside clean white speech bubbles, spelled exactly as written above. Each bubble's tail points at its speaker. No other text, no narration boxes, no page number, no signature, no watermark.`;
}

export function editPrompt(instruction: string) {
  return `Edit this manga page: ${instruction.trim()}
Change only what the instruction asks for. Keep the panel layout, every other panel, the character designs, the lettering and the art style exactly as they are.`;
}

/**
 * Turns the finished page into a colour key for the video model, which copies whatever its
 * reference shows: a black-and-white page gives a black-and-white film, and drawn sound
 * effects come back as on-screen text. So the key is coloured and stripped of lettering.
 */
export function colourPrompt(script: Script, styleId: string) {
  const style = getStyle(styleId);
  return `Turn this manga page into a clean full-colour anime storyboard: ${style.anime}.
1. Colourise every panel: natural skin tones, coloured hair, eyes, clothes, sky and lighting. Use these character colours consistently:
${script.characters.map((c) => `- ${c.name}: ${c.look}`).join("\n")}
2. Remove all text: every speech bubble, every sound-effect lettering and every caption. Paint in the artwork that would be behind them so no trace or empty shape is left.
Keep the panel layout, the compositions, the characters and every other line of the drawing exactly as they are.`;
}

/**
 * Video prompt built from the script alone. The director normally writes a better one
 * after looking at the finished page; this is the fallback when that call fails.
 */
export function filmPrompt(script: Script, styleId: string, seconds: number) {
  const style = getStyle(styleId);
  const each = seconds / script.panels.length;
  const shots = script.panels
    .map((p, i) => {
      const from = (i * each).toFixed(1);
      const to = ((i + 1) * each).toFixed(1);
      const speech = p.dialogue.map((d) => ` ${d.speaker} says: "${d.line}"`).join("");
      return `Shot ${i + 1} (${from}s to ${to}s), ${p.shot}: ${p.motion}${speech}`;
    })
    .join("\n");
  return `${filmRules(style.anime, seconds)}

${shots}

Sound: voiced dialogue, fitting sound effects and a short score that builds to the final shot.`;
}

export function filmRules(animeStyle: string, seconds: number) {
  return `Adapt the manga page in the reference image into one cohesive ${seconds}-second anime sequence: ${animeStyle}.
Each panel becomes one shot, in reading order, with clean cuts between shots. Keep every character's design and outfit exactly as drawn on the page and consistent across all shots. Treat the page as line art and storyboard, not as the colour palette: render fully coloured animation with natural skin tones, coloured hair, clothes and lighting, even where the page is black and white. No manga panel borders, no speech bubbles, no on-screen text or captions, and never show the page itself.`;
}
