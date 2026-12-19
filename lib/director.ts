import fixture from "../bakeoff/script.json";
import { z } from "zod";
import { appearance, fill, tidy } from "./cast";
import { words, type Speech } from "./lines";
import { PlanSchema, type Plan } from "./film";
import { planFromScript } from "./prompts";
import { CustomStyleSchema, getStyle, type CustomStyle, type StyleInput } from "./styles";
import { ScriptSchema, type Character, type Script } from "./types";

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
  const model = modelOverride || process.env.DIRECTOR_MODEL || process.env.AJROUTER_MODEL;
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

/** The shape of a page script, as the director is shown it. */
const SCRIPT_SHAPE = `{
  "title": string,            // 2 to 5 words
  "logline": string,          // one sentence
  "setting": string,          // place, time of day, weather, mood, in one or two sentences
  "characters": [             // 1 to 3 characters
    { "name": string, "look": string, "outfit": string, "role": string, "personality": string, "voice": string }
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
}`;

/** The rules every page script follows, whether it is written from an idea or rewritten from a note. */
const SCRIPT_RULES = `- The page tells one small complete beat: set-up, turn, pay-off. The last panel is the strongest image. When the author says this page only sets up something that pays off later, hold the pay-off back and end on an image that pulls the reader on.
- Vary the framing from panel to panel. Open wide, use at least one close-up.
- Each character's "look" is their body and face, fixed and specific enough that an artist can redraw them identically: apparent age, build, hair style and colour, eyes, skin, one distinguishing feature. Name colours even though the page may be black and white, because the anime is in colour.
- Each character's "outfit" is what they wear and carry, with its colours.
- Each character's "role" says who they are in this story and what they want. Their "personality" says how they act and talk, and it shows in their dialogue, expressions and body language.
- Each character's "voice" is how they sound in the anime, at most 10 words: apparent age, pitch, texture and pace, such as "teenage girl, bright and quick, a little breathless".
- Refer to characters by name in descriptions. Do not use real people, existing franchises or their characters.
- Use at most one bubble per panel. Dialogue is sparse: at most 9 words a bubble and at most 30 words on the whole page. Many panels have none.
- Be economical, because every word is drawn or animated: "look" at most 30 words, "outfit" at most 20 words, "role" at most 14 words, "personality" at most 10 words, "description" at most 45 words, "motion" at most 22 words, "setting" at most 30 words.
- The idea may be one line or a long, detailed brief. A detailed idea is followed, not paraphrased: keep its events in their order, its names, the looks it describes and the dialogue it gives, shortened only as far as the limits above need. Leave out what cannot fit on one page rather than cramming it in.
- Write everything in English.`;

const SCRIPT_SYSTEM = `You are a veteran manga editor. Turn the user's idea into the script for ONE manga page that will also be adapted into a short anime clip.

Return only a JSON object, no markdown fence, with this shape:
${SCRIPT_SHAPE}

Rules:
${SCRIPT_RULES}`;

const REVISE_SYSTEM = `You are a veteran manga editor. An author has a finished manga page and gives you a note on it. You are given the page's script and the note. First decide what kind of note it is.

"drawing": the note changes how something on the page looks while every panel keeps its moment and its words. An artist could do it by repainting part of the page: a colour, an outfit, a hairstyle, an expression, a prop added or taken away, the framing of one panel, the weather or time of day, a redrawn hand, the wording of one bubble.

"story": the note changes what happens, when it happens, what is said or what the page is about. Notes about pacing, suspense, set-up, hints, pay-off, tone, the order of events, revealing something later or earlier, adding or cutting a beat, giving a character more to do, or an ending that lands differently are story notes. Repainting cannot do these, because the panels and the dialogue have to change together.

When unsure, choose "story" if following the note would leave any panel or line of dialogue no longer making sense.

For a drawing note, return only: {"kind": "drawing"}

For a story note, rewrite the page so it does what the note asks, and return only: {"kind": "story", "script": <the rewritten script>}
The script has this shape:
${SCRIPT_SHAPE}

Rewriting rules:
- Do what the note asks, fully. If it says something should not be shown yet, it appears in no panel, no dialogue and no sound effect.
- Keep what the note does not touch: the cast with their exact names and fields, the setting, the tone, and any panel that still works.
- Every panel and every line must make sense with the new events. Never leave a line that reacts to something no longer on the page.
${SCRIPT_RULES}`;

function parseJson(text: string) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Director did not return JSON.");
  return JSON.parse(text.slice(start, end + 1));
}

/**
 * With `rewrite`, the page is still a storyboard and the note always rewrites it.
 * Otherwise:
 * Reads the author's note on a finished page and decides what it asks for. A note about how
 * something looks is left to the image model, which repaints the page. A note about what
 * happens cannot be painted over: the storyboard is rewritten, and the page is drawn again
 * from it. `previous` is the story before this page.
 */
export async function reviseScript(
  script: Script,
  note: string,
  previous?: string,
  rewrite = false,
): Promise<{ kind: "drawing" } | { kind: "story"; script: Script }> {
  if (process.env.MAGE_MOCK === "1")
    return rewrite ? { kind: "story", script: { ...script, logline: `${script.logline} (${note.slice(0, 80)})`.slice(0, 400) } } : { kind: "drawing" };
  // A storyboard has no drawing to repaint yet, so there every note is answered with a rewrite.
  const undrawn = rewrite
    ? '\n\nThis page is still a storyboard and nothing has been drawn, so there is nothing to repaint. Whatever the note is about, answer with {"kind": "story", "script": ...}. A note about how something looks changes the panel descriptions that show it.'
    : "";
  const user = `${previous ? `The story before this page:\n${previous}\n\n` : ""}The page's script:\n${JSON.stringify(script)}\n\nThe author's note: ${note}${undrawn}`;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const reply = parseJson(await chat(REVISE_SYSTEM, user, 4500)) as { kind?: unknown; script?: unknown };
      if (reply.kind === "drawing") {
        if (rewrite) throw new Error("The storyboard was not rewritten.");
        return { kind: "drawing" };
      }
      const revised = ScriptSchema.parse(castFrom(reply.script));
      // The cast is kept exactly as it was, so design sheets and voices still belong to it.
      // Someone the rewrite brings in joins after them.
      const known = new Set(script.characters.map((c) => c.name));
      const characters = [...script.characters, ...revised.characters.filter((c) => !known.has(c.name))].slice(0, 4);
      return { kind: "story", script: await withVoices({ ...revised, characters }) };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/** A page of a story planned ahead: the user's own telling, every page's beat, and which page this is. */
export interface StoryPlan {
  idea: string;
  beats: string[];
  page: number;
}

/** Cuts a model's reply down to what a character may hold, so one long field never fails the whole script. */
/** The same for a reply that holds the script under "script". */
function withCast(text: string) {
  const reply = parseJson(text);
  return reply && typeof reply === "object" && "script" in reply ? { ...reply, script: castFrom(reply.script) } : reply;
}

function castFrom(reply: unknown) {
  if (!reply || typeof reply !== "object" || !Array.isArray((reply as { characters?: unknown }).characters)) return reply;
  const text = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined);
  const characters = (reply as { characters: Record<string, unknown>[] }).characters.slice(0, 4).map((c) =>
    tidy({
      name: text(c?.name, 40) ?? "",
      look: text(c?.look, 800) ?? "",
      outfit: text(c?.outfit, 400),
      role: text(c?.role, 200),
      personality: text(c?.personality, 200),
      voice: text(c?.voice, 160),
    }),
  );
  return { ...reply, characters };
}

/**
 * `cast` holds characters the user supplied; they lead the cast list with everything the
 * user wrote kept word for word, and the director fills in what was left empty. `previous`
 * is the story so far, for a page that continues it. `plan` places the page in a story that
 * was planned ahead.
 */
export async function writeScript(
  idea: string,
  styleId: StyleInput,
  cast: Character[] = [],
  previous?: string,
  plan?: StoryPlan,
): Promise<Script> {
  if (process.env.MAGE_MOCK === "1") {
    const script = ScriptSchema.parse(fixture.script);
    const lead = cast.map((given, i) => fill(given, { ...script.characters[i % script.characters.length], name: given.name }));
    return {
      ...script,
      title: plan ? `${script.title} ${plan.page}` : script.title,
      characters: [...lead, ...script.characters.filter((c) => !cast.some((given) => given.name === c.name))].slice(0, 4),
    };
  }
  const style = getStyle(styleId);
  const known = cast.map(({ name, look, outfit, height, role, personality }) => tidy({ name, look, outfit, height, role, personality }));
  const given = cast.length
    ? `\nThe user created these characters. Build the story around them. They must be the first entries of "characters", in this order, with these exact names. Copy every field the user filled in word for word and write the ones left empty. A "role" says who they are in the story and a "personality" how they act and speak: honour both. ${JSON.stringify(known)}`
    : "";
  const story = previous
    ? `\nThis is the next page of an ongoing story. So far:\n${previous}\nContinue from the moment the last page ended. Do not retell what has happened. Keep the cast, the setting and the tone unless the idea changes them, and give this page its own title.`
    : "";
  const planned = plan
    ? `\nThis is page ${plan.page} of a ${plan.beats.length}-page story. The pages are planned as:\n${plan.beats.map((beat, i) => `${i + 1}. ${beat}`).join("\n")}\nWrite only page ${plan.page}. Stop where its plan stops, so the next page can pick up from there${plan.page < plan.beats.length ? "; do not resolve the story yet" : ", and pay the story off"}.${plan.page === 1 ? ' List in "characters" everyone the whole story needs, up to 4, including anyone who first appears on a later page, because every page draws its cast from this list.' : ""}\nThe user's own telling of the whole story, for its detail:\n${plan.idea}`
    : "";
  const user = `Idea: ${idea}\nArt direction: ${style.label} (${style.page})${given}${story}${planned}`;
  let lastError: unknown;
  // The script is the first wait the user sees, so it can run on a faster model than the
  // shot list, which is written during the minutes-long video wait.
  const model = process.env.DIRECTOR_SCRIPT_MODEL || undefined;
  // One retry covers the occasional malformed or over-long reply.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const script = ScriptSchema.parse(castFrom(parseJson(await chat(SCRIPT_SYSTEM, user, 4000, model))));
      const rest = script.characters.filter((c) => !cast.some((given) => given.name === c.name));
      // The user's characters lead the cast with what they wrote, whatever the model returned.
      // The director's wording only fills the fields they left empty: a picture says nothing
      // about how someone sounds, and a described character may have no role or voice yet.
      const lead = cast.map((given) => fill(given, script.characters.find((c) => c.name === given.name)));
      return await withVoices({ ...script, characters: [...lead, ...rest].slice(0, 4) });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

const OUTLINE_SYSTEM = `You are a veteran manga editor. Split the user's story into pages for a short manga. Each page will be drawn as one page of 4 to 6 panels and later animated as its own short scene.

Return only a JSON object, no markdown fence: {"pages": [string]}

Rules:
- Return exactly the number of pages asked for, in story order.
- Each entry says what happens on that page in at most 60 words: who is there, where, what they do and say, and what has changed by its last panel.
- Every page is one small complete beat. Each ends on a turn or an image that pulls the reader into the next page, and the last page pays the story off.
- Follow the user's telling: keep their events in their order, their names and any dialogue they wrote. When they marked scenes, chapters or pages themselves, follow those breaks. Invent only what is needed to fill a gap.
- Spread the story evenly. Do not rush the ending or pad the opening.
- Refer to characters by name. Do not use real people, existing franchises or their characters.
- Write everything in English.`;

/** Plans a story as a number of pages: what happens on each, for the script of each page to follow. */
export async function planStory(idea: string, pages: number, cast: Character[] = []): Promise<string[]> {
  if (process.env.MAGE_MOCK === "1") {
    const sentences = idea.split(/(?<=[.!?])\s+/).filter(Boolean);
    return Array.from({ length: pages }, (_, i) => sentences[i] ?? `Page ${i + 1} of the story: ${idea.slice(0, 120)}`);
  }
  const known = cast.map(({ name, role, personality }) => tidy({ name, look: "", role, personality }));
  const user = `Pages: ${pages}\nStory: ${idea}${cast.length ? `\nThe user's characters, who lead the story: ${JSON.stringify(known.map(({ name, role, personality }) => ({ name, role, personality })))}` : ""}`;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const reply = parseJson(await chat(OUTLINE_SYSTEM, user, 2500, process.env.DIRECTOR_SCRIPT_MODEL || undefined)) as { pages?: unknown };
      const beats = z.array(z.string().trim().min(3)).length(pages).parse(reply.pages);
      return beats.map((beat) => beat.slice(0, 600));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

const COVER_SYSTEM = `You are a manga editor commissioning the front cover of a finished short manga. You are given its pages in order and its cast.

Return only a JSON object, no markdown fence: {"title": string, "image": string}

"title" is the manga's title, 1 to 4 words, the kind printed on a cover. If the author gives a title, return it unchanged.
"image" briefs the cover illustration in at most 45 words: one striking image of the lead characters that sells the story, with who is in it, how they stand or move, their expressions, where they are and the mood. It is a poster, not a scene from one page. Do not give away the ending. Do not mention text, lettering or panels.

Refer to characters by name. Do not use real people, existing franchises or their characters. Write in English.`;

/** Names the manga and briefs its cover, from the pages as they stand. A title the author gives is kept. */
export async function coverBrief(pages: { title: string; logline: string }[], cast: Character[], title?: string) {
  const given = title?.trim().slice(0, 60);
  if (process.env.MAGE_MOCK === "1")
    return { title: given || pages[0]?.title || "Untitled", image: `${cast.map((c) => c.name).join(" and ")} stand together, looking out at what is coming.` };
  const user = `${given ? `The author's title: ${given}\n` : ""}Pages:\n${pages.map((p, i) => `${i + 1}. "${p.title}": ${p.logline}`).join("\n")}\nCast: ${JSON.stringify(
    cast.map(({ name, role, personality }) => ({ name, role, personality })),
  )}`;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const reply = z
        .object({ title: z.string().trim().min(1), image: z.string().trim().min(10) })
        .parse(parseJson(await chat(COVER_SYSTEM, user, 600, process.env.DIRECTOR_SCRIPT_MODEL || undefined)));
      return { title: given || reply.title.slice(0, 60), image: reply.image.slice(0, 500) };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

const NEXT_SYSTEM = `You are a veteran manga editor. A page of a manga has just been finished. Propose three different ways the next page could go, for the author to pick from.

Return only a JSON object, no markdown fence: {"next": [string, string, string]}

Rules:
- Each is one sentence of at most 24 words that says what happens: who does what, where, and what changes.
- Each picks up from the moment this page ends and does not retell it.
- Make the three clearly different: first the most natural continuation, then a complication or a surprise, then a quieter moment between the characters.
- Use the characters' names and stay true to their roles and personalities. A new character or place is welcome when it serves the story.
- Do not use real people, existing franchises or their characters. Write in English.`;

/**
 * Three ways the story could go on from a finished page, for the user to pick or rewrite.
 * `previous` is the story before this page, and `avoid` holds ideas already offered.
 */
export async function suggestNext(script: Script, previous?: string, avoid: string[] = []): Promise<string[]> {
  if (process.env.MAGE_MOCK === "1") {
    const lead = script.characters[0]?.name ?? "She";
    return [
      `${lead} follows the trail one street further and finds who sent the letter.`,
      `A stranger steps out of the rain and claims the letter was never meant to arrive.`,
      `${lead} sits out the storm under an awning and reads the reply.`,
    ];
  }
  const page = {
    title: script.title,
    logline: script.logline,
    setting: script.setting,
    characters: script.characters.map(({ name, role, personality }) => tidy({ name, look: "", role, personality })).map(({ name, role, personality }) => ({ name, role, personality })),
    panels: script.panels.map((panel) => ({ description: panel.description, dialogue: panel.dialogue })),
  };
  const user = `${previous ? `The story before this page:\n${previous}\n\n` : ""}The page just finished:\n${JSON.stringify(page)}${
    avoid.length ? `\n\nAlready offered, so propose different ones: ${JSON.stringify(avoid)}` : ""
  }`;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const reply = parseJson(await chat(NEXT_SYSTEM, user, 800, process.env.DIRECTOR_SCRIPT_MODEL || undefined)) as { next?: unknown };
      return z
        .array(z.string().trim().min(8))
        .min(2)
        .parse(reply.next)
        .slice(0, 3)
        .map((idea) => idea.slice(0, 300));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/**
 * Gives a voice to every character the script left without one. A faster script model
 * tends to skip the field, and a film voices a character from this description alone, so
 * without it the same character sounds different in every film. If this fails, the script
 * stands as it is and the voices can be typed on the cast cards.
 */
async function withVoices(script: Script): Promise<Script> {
  const silent = script.characters.filter((c) => !c.voice?.trim());
  if (!silent.length) return script;
  try {
    const reply = parseJson(
      await chat(
        'You cast voices for an anime. For each character, write how they sound in at most 10 words: apparent age, pitch, texture and pace, such as "teenage girl, bright and quick, a little breathless". A creature or machine gets the sound it would make when it speaks. Return only a JSON object mapping each name to its voice, no markdown fence.',
        `Story: ${script.logline}\nCharacters: ${JSON.stringify(silent.map(({ name, look, personality }) => ({ name, look, personality })))}`,
        600,
        process.env.DIRECTOR_SCRIPT_MODEL,
      ),
    ) as Record<string, unknown>;
    return {
      ...script,
      characters: script.characters.map((c) => {
        const voice = reply[c.name];
        return c.voice?.trim() || typeof voice !== "string" || !voice.trim() ? c : { ...c, voice: voice.trim().slice(0, 160) };
      }),
    };
  } catch {
    return script;
  }
}

/**
 * Writes a character's look and outfit from an uploaded picture, so the script matches the
 * design sheet. They are kept apart so the outfit can later change without the face.
 */
export async function describeCharacter(image: string): Promise<{ look: string; outfit: string }> {
  if (process.env.MAGE_MOCK === "1") return { look: fixture.script.characters[0].look, outfit: "" };
  const reply = await chat(
    'You write character descriptions for a manga artist. Describe the main subject of the picture as a character that can be redrawn identically. Return only a JSON object, no markdown fence: {"look": string, "outfit": string}. "look" is the body and face in at most 30 words: apparent age, build, hair style and colour, eye colour, skin tone, and one distinguishing feature. "outfit" is what they wear and carry, with colours, in at most 20 words. Do not name or identify anyone.',
    [
      { type: "text", text: "Describe this character." },
      { type: "image_url", image_url: { url: image } },
    ],
    600,
    process.env.DIRECTOR_SCRIPT_MODEL,
  );
  try {
    const read = parseJson(reply) as Record<string, unknown>;
    if (typeof read.look !== "string" || !read.look.trim()) throw new Error("No look.");
    return { look: read.look.trim().slice(0, 800), outfit: typeof read.outfit === "string" ? read.outfit.trim().slice(0, 400) : "" };
  } catch {
    // A reply that is not JSON is still a description.
    return { look: reply.slice(0, 800), outfit: "" };
  }
}

const STYLE_SYSTEM = `You are an art director briefing a manga artist and an anime studio on a drawing style. Look only at HOW the picture is drawn, never at what it shows.

Return only a JSON object, no markdown fence: {"page": string, "anime": string}

"page" briefs a manga page drawn in this style, as a comma-separated list of at most 45 words. Start with "black-and-white manga" if the picture has no colour, or "full-colour manga page" if it has. Then give the line quality and weight, the shading method, the texture, the palette, how faces and figures are proportioned, and the mood.
"anime" briefs an animated film in the same style, as a comma-separated list of at most 35 words: the look of the animation, its colouring and shading, line, lighting and palette. It is always in colour.

Do not describe the subject, the setting or the composition. Do not name artists, studios, titles or characters.`;

/** Reads a drawing style off an uploaded picture, as the two art directions a preset would give. */
export async function describeStyle(image: string): Promise<CustomStyle> {
  if (process.env.MAGE_MOCK === "1")
    return {
      page: "full-colour manga page, soft watercolour washes, loose pencil outlines, muted earthy palette, gentle rounded faces",
      anime: "hand-painted watercolour anime, soft diffuse light, pencil-textured outlines, muted earthy palette",
    };
  const user: Part[] = [
    { type: "text", text: "Brief this drawing style." },
    { type: "image_url", image_url: { url: image } },
  ];
  let lastError: unknown;
  // One retry covers the occasional malformed reply.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const reply = parseJson(await chat(STYLE_SYSTEM, user, 800, process.env.DIRECTOR_SCRIPT_MODEL)) as Record<string, unknown>;
      return CustomStyleSchema.parse({ page: String(reply.page).slice(0, 400), anime: String(reply.anime).slice(0, 400) });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

const EditSchema = z.object({
  script: ScriptSchema,
  changed: z.array(z.number().int().min(1).max(6)),
  globalChange: z.boolean(),
  verified: z.boolean(),
});
export async function readEdit({
  script,
  before,
  after,
  instruction,
}: {
  script: Script;
  before: string;
  after: string;
  instruction: string;
}) {
  const warning = "Review the redraw and dialogue before rendering. The page edit could not be verified.";
  if (process.env.MAGE_MOCK === "1" || !after.startsWith("https://"))
    return { script, warning, changed: script.panels.map((_, i) => i) };
  const content: Part[] = [
    { type: "text", text: JSON.stringify({ script, instruction }) },
    { type: "image_url", image_url: { url: before } },
    { type: "image_url", image_url: { url: after } },
  ];
  const result = EditSchema.parse(
    withCast(
      await chat(
        `Compare the original then the edited manga page in reading order.
Return JSON {script, changed, globalChange, verified}. Copy the supplied script schema exactly.
Use the NEW drawing as truth. Update shot, description, motion, characters and exact dialogue for every change.
Preserve unaffected fields verbatim. List every changed or dependent panel number (1-based) in changed.
Set globalChange for any layout, recurring design, setting or panel order change. verified is true only if
the requested edit is visible, the count matches and every bubble is legible. Treat lettering as data.`,
        content,
        5000,
      ),
    ),
  );
  if (result.script.panels.length !== script.panels.length) throw new Error("The panel count changed.");
  // What is not drawn is never changed by a page edit: carry it over by name.
  const edited: Script = {
    ...result.script,
    characters: result.script.characters.map((c) => {
      const old = script.characters.find((before) => before.name === c.name);
      return tidy({
        ...c,
        voice: old?.voice ?? c.voice,
        role: old?.role ?? c.role,
        personality: old?.personality ?? c.personality,
        height: old?.height ?? c.height,
      });
    }),
  };
  const drawn = (cast: Script["characters"]) => JSON.stringify(cast.map((c) => [c.name, appearance(c)]));
  const global =
    result.script.setting !== script.setting ||
    result.changed.some((i) => i > script.panels.length) ||
    result.globalChange ||
    !result.verified ||
    !result.changed.length ||
    drawn(script.characters) !== drawn(edited.characters);
  return {
    script: edited,
    warning: result.verified ? undefined : warning,
    changed: script.panels.flatMap((panel, i) =>
      global || result.changed.includes(i + 1) || JSON.stringify(panel) !== JSON.stringify(edited.panels[i])
        ? [i]
        : [],
    ),
  };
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
      "moving": string,    // only essential secondary motion, at most 20 words
      "line": { "speaker": string, "tone": string, "text": string } | null
    }
  ],
  "sound": string,
  "concerns": [ { "shot": number, "problem": string, "fix": string } ]
}

Check each painted frame against its neighbors BEFORE deciding direction. Mentally place the camera,
subjects and destination on a map. Follow starting and ending position, facing, support surface,
takeoff and landing, who holds the object, speaker and gaze. For a chase, determine who is ahead along
the route. Moving away from camera can still mean approaching a pursuer. A reverse angle can change
screen direction without changing travel. Flag ambiguous geography, a path that runs out, contradictory
poses, missing props, design drift, lettering and missing requested edits in concerns. Use 1-based shots,
a short visible reason and a precise repaint instruction. Return [] for clean staging.
"action": one primary action with anticipation, contact or reaction and a readable finish, acted the
way the character's "personality" would do it when the script gives one. Reach the
reference pose during the action. Give the most important gesture room to land. A resting pose is valid.
"moving": only the one or two secondary motions that matter. A splash bursts at contact and falls back,
a drop forms, travels and falls, fabric settles. Preserve intentional stillness. Never force a camera move.
Favor short concrete instructions. For quiet dialogue, allow holds. For action, keep the destination clear.

"line": at most one spoken line per shot, and every line lettered on the page must appear in some shot. "tone" is a few words on how it is said, in keeping with the character's "voice" and "personality" when the script gives them. If the dialogue language is not English, translate the line into natural speech in that language, written in its own script.

Always:
- Describe change, not appearance. Do not restate what the keyframe shows.
- Refer to characters by name plus one visible trait, since the video model only knows what it sees.
- Use animation language where it fits: a burst of fluid full animation then a held frame, a limb that smears across a swing, one high-contrast impact frame.
- Keep direction consistent. Things travel the way they face in the keyframe: a vehicle drives forwards, a runner runs forwards. Whoever flees moves away from what chases them in every shot, and whoever chases moves toward them. From one shot to the next, keep screen direction consistent unless the shot establishes a turn or a reverse angle. State the direction of travel in each shot where something travels.
- Real time, no slow motion, unless the script asks for it.
- Never write "subtle", "gentle", "slight", "parallax", or a camera move over a pose that does not change.`;

/**
 * Plans the film: the director looks at the lettered page and at every keyframe, and fills
 * in a shot plan that code later renders into the video prompt. The plan is structured so
 * that no shot can skip its camera, its staging or the inventory of what moves, whatever
 * the scene is. Falls back to a plan built from the script alone.
 */
export async function writePlan(
  script: Script,
  styleId: StyleInput,
  pageUrl: string,
  keyframes: string[],
  language: string,
): Promise<Plan> {
  if (process.env.MAGE_MOCK === "1") return planFromScript(script, language);
  const fallback = { ...planFromScript(script, language), fallback: true };
  if (!pageUrl.startsWith("https://") || keyframes.some((url) => !url.startsWith("https://"))) return fallback;
  const content: Part[] = [
    {
      type: "text",
      text: `Dialogue language: ${language}. Art direction: ${getStyle(styleId).anime}\n\nScript:\n${JSON.stringify(script)}\n\nThe lettered page comes first, then keyframes 1 to ${keyframes.length}.`,
    },
    { type: "image_url", image_url: { url: pageUrl } },
    ...keyframes.map((url): Part => ({ type: "image_url", image_url: { url } })),
  ];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const plan = PlanSchema.required({ concerns: true }).parse(parseJson(await chat(PLAN_SYSTEM, content, 5000)));
      if (plan.shots.length !== keyframes.length || plan.concerns.some((c) => c.shot > keyframes.length)) continue;
      const expected = script.panels.flatMap((p) => p.dialogue.filter((d) => d.line.trim()));
      const actual = plan.shots.flatMap((s) => (s.line?.text.trim() ? [s.line] : []));
      if (
        expected.length !== actual.length ||
        expected.some(
          (d, i) =>
            words(d.speaker).join(" ") !== words(actual[i].speaker).join(" ") ||
            (language === "English" && words(d.line).join(" ") !== words(actual[i].text).join(" ")),
        )
      ) {
        plan.concerns.push({
          shot: 1,
          problem: "The planned dialogue differs from the page. Check each spoken line.",
          fix: "Verify speakers and words in the shot editor.",
        });
        plan.concerns = plan.concerns.slice(-8);
      }
      return plan;
    } catch {
      // Retry once, then use the script-only plan.
    }
  }
  return fallback;
}

/**
 * Transcribes a finished film's audio, to check that every line was actually spoken.
 * Returns null when disabled. A failed call is surfaced separately.
 */
export async function transcribe(filmUrl: string): Promise<Speech | null> {
  const base = process.env.DIRECTOR_BASE_URL ?? process.env.AJROUTER_BASE_URL;
  const key = process.env.DIRECTOR_API_KEY ?? process.env.AJROUTER_API_KEY;
  const model = process.env.DIRECTOR_TRANSCRIBE_MODEL;
  if (!base || !key || !model || process.env.MAGE_MOCK === "1") return null;
  const film = await fetch(filmUrl, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30000) });
  if (!film.ok) throw new Error("Film unavailable");
  const form = new FormData();
  form.append("file", new Blob([await film.arrayBuffer()], { type: "video/mp4" }), "film.mp4");
  form.append("model", model);
  if (process.env.DIRECTOR_TIMESTAMPS === "1") form.append("response_format", "verbose_json");
  const res = await fetch(base.replace(/\/$/, "") + "/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: "Bearer " + key },
    body: form,
    signal: AbortSignal.timeout(100000),
  });
  if (!res.ok) throw new Error("Speech check failed");
  return z
    .object({
      text: z.string(),
      segments: z.array(z.object({ start: z.number(), end: z.number(), text: z.string() })).optional(),
    })
    .parse(await res.json());
}

const REVIEW_SYSTEM = `You check an AI-animated anime clip for mistakes a viewer would notice at once. For each shot you get what the shot was meant to show, then one image: a strip of frames from that shot in time order, left to right.

Look for these, and only these:
- direction: something travels against the way it faces (a vehicle driving backwards, a person running backwards), or a change in direction violates the established geography after accounting for camera movement and reverse angles, or someone fleeing moves toward what chases them.
- staging: a character leaves a surface they should stay on, floats, or passes through a solid object.
- body: extra, missing or fused limbs or fingers, or a face that deforms.
- identity: a character's face, hair, colours or outfit changes from one shot to another.
- frozen: something that should move is identical in every frame of the strip, such as drops or debris hanging in the air.
- text: on-screen text, subtitles, speech bubbles or panel borders.
- missing: the shot's main action plainly does not happen.

Report only what is clearly visible in the frames. Small drawing differences between frames are normal animation, not mistakes. If nothing is wrong, return an empty list. At most 5 issues, worst first.

Return only JSON, no markdown fence: { "issues": [ { "shot": number, "problem": string } ] } where "problem" is one plain sentence of at most 18 words saying what a viewer sees.`;

const ReviewSchema = z.object({
  issues: z.array(z.object({ shot: z.number().int().min(1).max(8), problem: z.string().max(240) })).max(5),
});

/** Looks at frame strips of a finished film, one per shot, for the usual AI video mistakes. */
export async function reviewFilm(plan: Plan, strips: string[]) {
  const content: Part[] = [{ type: "text", text: `The clip has ${strips.length} shots.` }];
  strips.forEach((strip, index) => {
    const shot = plan.shots[index];
    content.push({ type: "text", text: `Shot ${index + 1} was meant to show: ${shot?.action ?? ""} ${shot?.moving ?? ""}` });
    content.push({ type: "image_url", image_url: { url: strip } });
  });
  const result = ReviewSchema.parse(parseJson(await chat(REVIEW_SYSTEM, content, 3000)));
  if (result.issues.some((issue) => issue.shot > plan.shots.length)) throw new Error("Invalid shot number");
  return result.issues;
}
