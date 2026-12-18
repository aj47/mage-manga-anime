import { z } from "zod";
import { filmOpening, filmPrompt, renderShots } from "./prompts";
import { getStyle } from "./styles";
import { ScriptSchema, type Script } from "./types";

/**
 * The director is the only text model in the app. Mage's API has image, video and audio
 * models but no LLM, so one sentence from the user is expanded here into a page script,
 * and later into a shot list written while looking at the finished page.
 * Any OpenAI-compatible chat endpoint works.
 */
type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

async function chat(system: string, user: string | Part[], maxTokens: number, modelOverride?: string) {
  const base = process.env.DIRECTOR_BASE_URL ?? process.env.AJROUTER_BASE_URL;
  const key = process.env.DIRECTOR_API_KEY ?? process.env.AJROUTER_API_KEY;
  const model = modelOverride ?? process.env.DIRECTOR_MODEL ?? process.env.AJROUTER_MODEL;
  if (!base || !key || !model) throw new Error("The director LLM is not configured.");

  const res = await fetch(`${base.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new Error(`Director returned ${res.status}`);
  const data = await res.json();
  // A reply cut off by the token limit is worse than none: a shot list would lose its last lines.
  if (data?.choices?.[0]?.finish_reason === "length") throw new Error("Director reply was cut off.");
  const text: unknown = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new Error("Director returned an empty reply.");
  return text.trim();
}

const SCRIPT_SYSTEM = `You are a veteran manga editor. Turn the user's idea into the script for ONE manga page that will also be adapted into a short anime clip.

Return only a JSON object, no markdown fence, with this shape:
{
  "title": string,            // 2 to 5 words
  "logline": string,          // one sentence
  "setting": string,          // place, time of day, weather, mood, in one or two sentences
  "characters": [             // 1 to 3 characters
    { "name": string, "look": string }
  ],
  "panels": [                 // 4 to 6 panels, 5 unless the idea needs otherwise
    {
      "shot": string,         // framing, e.g. "wide establishing shot", "extreme close-up on eyes", "low-angle full body"
      "description": string,  // what is drawn: who, doing what, where, expression, lighting
      "dialogue": [ { "speaker": string, "line": string } ],  // 0 to 2 bubbles
      "sfx": string | null,   // drawn sound effect such as "KRAK!", or null
      "motion": string        // how this panel moves as an anime shot: camera move plus subject action, one sentence
    }
  ]
}

Rules:
- The page tells one small complete beat: set-up, turn, pay-off. The last panel is the strongest image.
- Vary the framing from panel to panel. Open wide, use at least one close-up.
- Each character's "look" is a fixed, specific visual description that an artist can redraw identically: apparent age, build, hair style and colour, eyes, outfit, one distinguishing feature. Name colours even though the page may be black and white, because the anime is in colour.
- Refer to characters by name in descriptions. Do not use real people, existing franchises or their characters.
- Dialogue is sparse: at most 9 words a bubble and at most 30 words on the whole page. Many panels have none.
- Be economical, because every word is drawn or animated: "look" at most 45 words, "description" at most 45 words, "motion" at most 22 words, "setting" at most 30 words.
- Write everything in English.`;

function parseJson(text: string) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Director did not return JSON.");
  return JSON.parse(text.slice(start, end + 1));
}

export async function writeScript(idea: string, styleId: string): Promise<Script> {
  const style = getStyle(styleId);
  const user = `Idea: ${idea}\nArt direction: ${style.label} (${style.page})`;
  let lastError: unknown;
  // The script is the first wait the user sees, so it can run on a faster model than the
  // shot list, which is written during the minutes-long video wait.
  const model = process.env.DIRECTOR_SCRIPT_MODEL;
  // One retry covers the occasional malformed or over-long reply.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return ScriptSchema.parse(parseJson(await chat(SCRIPT_SYSTEM, user, 4000, model)));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/** Writes a character's look from an uploaded picture, so the script matches the design sheet. */
export async function describeCharacter(image: string) {
  return chat(
    "You write character descriptions for a manga artist. Describe the main subject of the picture as a character that can be redrawn identically: apparent age, build, hair style and colour, eye colour, skin tone, outfit, and one distinguishing feature. One sentence of at most 45 words. Do not name or identify anyone. Return only the description.",
    [
      { type: "text", text: "Describe this character." },
      { type: "image_url", image_url: { url: image } },
    ],
    600,
    process.env.DIRECTOR_SCRIPT_MODEL,
  );
}

const PLAN_SYSTEM = `You are an anime director planning how a finished manga page is animated. You are shown the lettered page, then one keyframe per panel in reading order. A video model will animate one clip with sound from those keyframes, which it gets as numbered reference images, and from your shot plan.

The lettered page is the source of truth for the story and the dialogue, even where it differs from the script. The keyframes are what the video model actually sees, so plan from what is drawn in them.

Return only a JSON object, no markdown fence:
{
  "shots": [            // exactly one per keyframe, in the same order
    {
      "seconds": number,   // relative length; give dialogue and the big beat more time
      "camera": string,    // one camera move with its direction and speed, at most 14 words
      "action": string,    // what the subject does, at most 45 words
      "moving": string,    // everything else in the frame that moves, at most 45 words
      "line": { "speaker": string, "tone": string, "text": string } | null
    }
  ],
  "sound": string        // ambience, effects and music across the clip, one sentence
}

"action": the keyframe is the peak of the shot, not its first frame. Write the body mechanics in order: the anticipation before the pose, the move into it, the contact or peak, the follow-through after it, the settle. One clear action per shot. Keep the staging physically possible: say what surface the character is on, which way they travel and where they end up. Nobody leaves a roof, ledge, floor or road unless the shot is a jump or a fall, and then say where they take off and land. A small figure running in a wide shot stays on a named path and stops or leaves frame before it ends.

"moving": go through the keyframe and account for everything in it that would move in life or is drawn caught mid-motion. Give each a verb and a life cycle, for example: splashes burst up at each footfall and fall back; debris flies outward and drops; sparks scatter and die; smoke rolls and thins; lightning forks, flashes and is gone; rain streaks down; drops run down a face and fall from the chin; tears well, spill and roll; sweat beads and flies off; steam curls up; liquid pours and ripples; hair and cloth whip and settle late; flags, leaves, cables and signs sway; screens and lights flicker; people and creatures in the background shift and react. If something is drawn hanging in mid-air, say where it came from and where it lands. Name at least three things, or as many as the frame holds. The keyframes are drawn without drops, splashes, sparks or debris on purpose, so the film has to be told to add them: include the ones the scene calls for. A frame with nothing left to move is a mistake.

"line": at most one spoken line per shot, and every line lettered on the page must appear in some shot. "tone" is a few words on how it is said. If the dialogue language is not English, translate the line into natural speech in that language, written in its own script.

Always:
- Describe change, not appearance. Do not restate what the keyframe shows.
- Refer to characters by name plus one visible trait, since the video model only knows what it sees.
- Use animation language where it fits: a burst of fluid full animation then a held frame, a limb that smears across a swing, one high-contrast impact frame.
- Real time, no slow motion, unless the script asks for it.
- Never write "subtle", "gentle", "slight", "parallax", or a camera move over a pose that does not change.`;

const PlanSchema = z.object({
  shots: z
    .array(
      z.object({
        seconds: z.number().positive().max(60),
        camera: z.string().min(3).max(300),
        action: z.string().min(10).max(700),
        moving: z.string().min(10).max(700),
        line: z.object({ speaker: z.string().max(60), tone: z.string().max(120), text: z.string().max(300) }).nullish(),
      }),
    )
    .min(1)
    .max(8),
  sound: z.string().min(3).max(500),
});

/**
 * Plans the film: the director looks at the lettered page and at every keyframe, and fills
 * in a shot plan that code renders into the video prompt. The plan is structured so that
 * no shot can skip its camera, its staging or the inventory of what moves, whatever the
 * scene is. Falls back to a plan built from the script alone.
 */
export async function writeFilmPrompt(
  script: Script,
  styleId: string,
  pageUrl: string,
  keyframes: string[],
  seconds: number,
  language: string,
) {
  const fallback = filmPrompt(script, styleId, seconds, language);
  if (!pageUrl.startsWith("https://") || keyframes.some((url) => !url.startsWith("https://"))) return fallback;
  const content: Part[] = [
    {
      type: "text",
      text: `Clip length: ${seconds} seconds. Dialogue language: ${language}. Art direction: ${getStyle(styleId).anime}\n\nScript:\n${JSON.stringify(script)}\n\nThe lettered page comes first, then keyframes 1 to ${keyframes.length}.`,
    },
    { type: "image_url", image_url: { url: pageUrl } },
    ...keyframes.map((url): Part => ({ type: "image_url", image_url: { url } })),
  ];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const plan = PlanSchema.parse(parseJson(await chat(PLAN_SYSTEM, content, 5000)));
      if (plan.shots.length !== keyframes.length) continue;
      return renderShots(filmOpening(styleId, seconds, plan.shots.length, language), plan.shots, plan.sound, seconds);
    } catch {
      // Retry once, then use the script-only plan.
    }
  }
  return fallback;
}
