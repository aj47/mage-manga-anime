import { filmOpening, filmPrompt } from "./prompts";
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

const FILM_SYSTEM = `You are an anime director. You are given a finished manga page and its script. A video model will animate it as one clip with sound. It receives one clean keyframe per panel as reference images, numbered in reading order, plus the prompt you write.

The lettered page is the source of truth for the story and the dialogue, even where it differs from the script.

Write, in this order:
1. The opening paragraph you are given, unchanged.
2. One numbered shot per panel, each starting "Shot N (start to end seconds) opens on reference image N." The time ranges add up exactly to the clip length; give the important beats more time.
3. One closing line of sound design (ambience, effects, music) that ends with "No other spoken lines."

How to write a shot:
- Describe what moves and changes. Do not describe what the keyframe already shows.
- One clear action and one camera move per shot.
- Write the body mechanics: anticipation, the action, the contact or peak, the follow-through, then a held pose.
- Use animation language where it fits: a burst of fluid full animation then a held frame, an arm that smears across a swing, a single high-contrast impact frame, hair and cloth that settle late.
- Keep the staging physically possible. Say what surface each character is on, which way they travel, and where they end up. Nobody leaves a roof, ledge, floor or road unless the shot is a jump or a fall, and then say where they take off and land. In a wide shot where a small figure runs, name the path they stay on and have them stop or leave frame before it ends.
- Real time, no slow motion, unless the script asks for it.
- Never write "subtle", "gentle", "parallax", or a camera move over a pose that does not change.
- At most one spoken line per shot. Give it as: NAME says, in a few words of tone: "line". Include every line lettered on the page. If the dialogue language is not English, translate each line into natural spoken lines in that language and write them in its own script.

Keep it under 2200 characters. Return only the prompt.`;

/** Looks at the finished page and writes the shot list. Falls back to a script-only prompt. */
export async function writeFilmPrompt(script: Script, styleId: string, pageUrl: string, seconds: number, language: string) {
  const fallback = filmPrompt(script, styleId, seconds, language);
  if (!pageUrl.startsWith("https://")) return fallback;
  try {
    const text = await chat(
      FILM_SYSTEM,
      [
        {
          type: "text",
          text: `Clip length: ${seconds} seconds. Dialogue language: ${language}.\n\nOpening paragraph:\n${filmOpening(styleId, seconds, script.panels.length, language)}\n\nScript:\n${JSON.stringify(script)}`,
        },
        { type: "image_url", image_url: { url: pageUrl } },
      ],
      4000,
    );
    return text.length > 200 && text.length < 4000 ? text : fallback;
  } catch {
    return fallback;
  }
}
