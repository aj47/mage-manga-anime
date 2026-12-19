import { drawn } from "./cast";
import { shotTimes, type Plan } from "./film";
import { getStyle, type StyleInput } from "./styles";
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

/**
 * A character design sheet, drawn from the written look. With a `picture`, the character is
 * based on its subject. With their earlier `sheet`, the face and build are kept and only what
 * the description changes is redrawn, which is how a character gets a new outfit. `dressed`
 * says the user chose the outfit, so it wins over whatever the reference wears.
 */
export function sheetPrompt(name: string, look: string, reference?: "picture" | "sheet", dressed = false) {
  const outfit = dressed ? " Dress them in the outfit described above, not in what the reference wears." : "";
  const based =
    reference === "picture"
      ? ` Base the character on the subject of the reference image: keep their face shape, hairstyle, build and distinguishing features, translated into this anime style.${outfit}`
      : reference === "sheet"
        ? ` The reference image is this character's earlier design sheet. Keep their face, hair, build and proportions exactly as drawn there, in the same style.${outfit}`
        : "";
  return `Anime character design sheet for ${name}: ${look}
Three views side by side on a plain white background, left to right: full-body front view, full-body three-quarter view, and a head-and-shoulders close-up with a neutral expression. The same character in all three. Full colour, clean line art, flat cel shading.${based}
No text, no labels, no background scenery.`;
}

/**
 * A few seconds of one character speaking, for a voice sample. Seed Audio reads the voice
 * from the description in brackets and speaks the quoted line.
 */
export function voicePrompt(name: string, voice: string, line: string, personality?: string) {
  const manner = personality?.trim() ? `; ${personality.trim().replace(/[.!?]*$/, "")}` : "";
  return `A quiet room, no music and no background sound. ${name} (${voice.trim().replace(/[.!?]*$/, "")}${manner}) says: "${line.trim().replace(/"/g, "'")}"`;
}

/** Tells an image model that the last attached image is there for its style and nothing else. */
const STYLE_NOTE = `\n\nThe last reference image shows the art style to draw this page in. Match how it is drawn: its line work, shading, texture and colour. Take nothing else from it: not its characters, its setting, its layout or any text in it.`;

/**
 * One prompt for the whole page, so the image model keeps style and characters coherent.
 * `designed` names the characters whose design sheets are attached, in attachment order.
 * With `styleReference`, the user's style picture is attached after them.
 */
export function pagePrompt(script: Script, styleId: StyleInput, designed: string[] = [], styleReference = false) {
  const style = getStyle(styleId);
  return `A complete, professionally drawn manga page: ${style.page}.
Portrait page with exactly ${script.panels.length} panels in a dynamic layout with varied panel sizes and clean white gutters. Reading order is left to right, top to bottom.

Characters, drawn identically in every panel they appear in:
${script.characters.map((c) => `- ${c.name}: ${drawn(c)}`).join("\n")}

Setting: ${script.setting}

${panelLines(script)}

Lettering is in English, in a hand-lettered manga font inside clean white speech bubbles, spelled exactly as written above. Each bubble's tail points at its speaker. No other text, no narration boxes, no page number, no signature, no watermark.${sheetNote(designed)}${
    styleReference ? STYLE_NOTE : ""
  }`;
}

/**
 * The cover of the whole manga: one illustration with the title lettered on it. `designed`
 * names the characters whose design sheets are attached, and with `styleReference` the
 * user's style picture follows them. A cover is in colour even when the pages are not.
 */
export function coverPrompt(
  title: string,
  image: string,
  characters: Script["characters"],
  styleId: StyleInput,
  designed: string[] = [],
  styleReference = false,
) {
  const style = getStyle(styleId);
  return `The front cover of a manga volume, a single full-colour illustration: ${style.anime}.
Portrait, full bleed, composed like a published cover: one striking image with room at the top for the title, not a page of panels.

Cover illustration: ${image}

Characters, drawn exactly as described:
${characters.map((c) => `- ${c.name}: ${drawn(c)}`).join("\n")}

The title "${title}" is lettered large across the top in a bold hand-drawn manga logo, spelled exactly as written. No other text of any kind: no subtitle, no author, no volume number, no price, no barcode, no speech bubbles, no signature, no watermark.${sheetNote(designed)}${
    styleReference ? STYLE_NOTE.replace("draw this page in", "draw this cover in") : ""
  }`;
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
  styleId: StyleInput,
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
Where a description or design sheet disagrees with the visible panel, preserve the page’s edited design, props and composition.
No text of any kind: no speech bubbles, no sound effects, no captions, no panel border.
This frame will be animated, so draw states, not moments. Draw what stays true for the whole shot: the place, the light, the weather in the air, the characters in their pose, and lasting conditions such as wet hair, soaked clothes, a flushed face or dirt on skin. Leave out every individual thing that is mid-motion or would move a moment later, because anything drawn here stays frozen in the film:
- on characters: no water droplets or streaks on skin, no tears, sweat beads, drool or blood drips. Show wet skin as an even sheen instead.
- around them: no splashes or spray, no flying debris, sparks or shattering glass, no dust or smoke puffs, no impact flashes, no motion blur, no objects hanging in mid-air.
The animators add all of those. Falling rain or snow in the air, clouds, glow and lit signs stay.
Character colours:
${script.characters.map((c) => `- ${c.name}: ${drawn(c)}`).join("\n")}${
    designed.length
      ? `\n\nThe first image is the manga page. The images after it are character design sheets, in this order: ${designed.join(", ")}. Match their colours and designs.`
      : ""
  }`;
}

/** What separates animation from a still that slides around. Opens every video prompt. */
export function filmOpening(styleId: StyleInput, seconds: number, shots: number, language: string) {
  return `A ${seconds}-second anime sequence of ${shots} shots joined by hard cuts: ${getStyle(styleId).anime}.
Hand-drawn 2D cel animation, cel-shaded characters over painted backgrounds. Real character animation: bodies change pose, faces act, hair and clothes follow through.
Each reference image is the key pose of its shot, in order. A shot starts just before its key pose, reaches it, and carries on past it. Anything a reference image shows frozen mid-motion, such as splashes, spray, debris, sparks, smoke, lightning, flying hair or cloth, is in motion in the film: it appears, travels and dissipates. Only solid scenery holds still. Never a still drawing with sliding or scaling layers.
Keep every character's design, colours and outfit exactly as in the reference images. All dialogue is spoken in ${language}. No on-screen text, no subtitles, no panel borders.`;
}

/** Ends a phrase with a full stop, so the parts of a shot never run together. */
const stop = (text: string) => text.trim().replace(/[.!?]*$/, ".");

/**
 * Builds the video prompt from a shot plan. Doing this in code keeps the things a model
 * gets wrong out of its hands: the time ranges always add up to the clip length, every
 * shot names its reference image, and the format never drifts.
 */
export function renderPlan(
  plan: Plan,
  styleId: StyleInput,
  seconds: number,
  language: string,
  voices: { name: string; voice?: string; handle?: string }[] = [],
) {
  const times = shotTimes(plan, seconds);
  const lines = plan.shots.map((shot, index) => {
    const speech = shot.line?.text.trim()
      ? ` ${shot.line.speaker} says, ${shot.line.tone || "plainly"}: "${shot.line.text.trim()}"`
      : "";
    return `Shot ${index + 1} (${times[index].from}s to ${times[index].to}s). Key pose: reference image ${index + 1}. Camera: ${stop(shot.camera)} Action: ${stop(shot.action)} Secondary motion: ${stop(shot.moving)}${speech}`;
  });
  const sound = plan.sound.replace(/\s*No other spoken lines\.?\s*$/i, "");
  // Only the characters who speak get a voice note, so the prompt never describes a voice nobody uses.
  const speakers = new Set(plan.shots.flatMap((s) => (s.line?.text.trim() ? [s.line.speaker.trim().toLowerCase()] : [])));
  const cast = voices.filter((v) => v.voice?.trim() && speakers.has(v.name.trim().toLowerCase()));
  // A character with a saved voice clip is voiced from it: Mage attaches the clip where the
  // prompt mentions its handle. A film takes three clips at most.
  let clips = 0;
  const voiced = cast.length
    ? `\n\nVoices, the same in every shot: ${cast
        .map((v) => (v.handle && clips++ < 3 ? `${v.name} speaks in the voice of @${v.handle}: ${stop(v.voice!)}` : `${v.name}: ${stop(v.voice!)}`))
        .join(" ")}`
    : "";
  return `${filmOpening(styleId, seconds, plan.shots.length, language)}\n\n${lines.join("\n\n")}${voiced}\n\nSound: ${stop(sound)} No other spoken lines.`;
}

/**
 * A plan built from the script alone, with no look at the art. The director normally
 * writes a better one from the page and keyframes; this is the fallback when that fails.
 */
export function planFromScript(script: Script, language: string): Plan {
  const dialogue = script.panels.flatMap((p, i) => p.dialogue.filter((d) => d.line.trim()).map((d) => ({ ...d, panel: i })));
  const concerns: NonNullable<Plan["concerns"]> = [];
  const count = script.panels.length;
  const lines = new Map<number, (typeof dialogue)[number]>();
  // Keep the lettering in reading order. Leave space for every remaining line.
  // A double bubble may need to start one shot earlier or finish in the next.
  let next = 0;
  for (const [i, line] of dialogue.entries()) {
    if (i >= count) {
      concerns.push({
        shot: line.panel + 1,
        problem: "No free slot for this line. Review the dialogue and combine or shorten it before rendering.",
        fix: "",
      });
      continue;
    }
    const slot = Math.max(next, Math.min(line.panel, count - (Math.min(dialogue.length, count) - i)));
    lines.set(slot, line);
    next = slot + 1;
    if (slot !== line.panel)
      concerns.push({
        shot: slot + 1,
        problem: "This line belongs to panel " + (line.panel + 1) + ". Check the speaker and timing.",
        fix: "",
      });
  }
  return {
    concerns: concerns.slice(-8),
    shots: script.panels.map((p, i) => {
      const d = lines.get(i);
      return {
        seconds: d ? 4 : 3,
        camera: p.shot,
        action: p.motion,
        moving: "Natural secondary movement that settles with the action",
        line: d ? { speaker: d.speaker, tone: `in ${language}`, text: d.line } : null,
      };
    }),
    sound: "Voiced dialogue, fitting sound effects and a short score that builds to the final shot.",
  };
}
