// Every product and technical decision behind Koma, with the reason and the
// evidence for it. The long-form log is DECISIONS.md; this is its illustrated
// version, rendered at /decisions. Media paths are under /public.

export type Media = {
  src: string;
  caption: string;
  /** Tall media (manga pages, phone screens) gets narrower columns. */
  tall?: boolean;
  /** Wide strips span the whole row. */
  wide?: boolean;
};

export type Decision = {
  id: string;
  title: string;
  date: string;
  why: string;
  /** Numbers that back the decision, shown as small facts. */
  facts?: string[];
  /** What is still unproven or left out. */
  open?: string;
  media?: Media[];
};

export type Chapter = { id: string; title: string; intro: string; decisions: Decision[] };

const m = (file: string) => `/decisions/media/${file}`;
const ui = (file: string) => `/decisions/ui/${file}`;

export const chapters: Chapter[] = [
  {
    id: "shape",
    title: "The shape of the product",
    intro:
      "The brief: a prompt becomes a multi-panel manga page, the page can be refined, and the page becomes a cohesive anime film. Judged on generation quality and simplicity, due in 48 hours.",
    decisions: [
      {
        id: "page-is-player",
        title: "The manga page is the source and the player",
        date: "18 Dec",
        why: "Mage's Story Studio and Sidekick already turn a prompt into a film. Koma is built around the page instead: you read it, edit it, and tap a panel to jump the film to that shot. A scrub highlights the panel it came from.",
        facts: [
          "Equal spacing landed a median 0.75 s late",
          "Matched cuts found 12 of 12 labelled transitions",
          "60 of 60 review samples stayed inside their shot",
        ],
        media: [
          { src: ui("panel-seek.gif"), caption: "Tapping a panel seeks the film to its shot" },
          { src: m("strip-planned.jpg"), caption: "The Last Dumpling, shot 3, sampled at planned times: two frames are already in the alley", wide: true },
          { src: m("strip-observed.jpg"), caption: "Same shot sampled between observed cuts: four chase frames", wide: true },
        ],
      },
      {
        id: "one-line",
        title: "One input and one button to start",
        date: "18 Dec",
        why: "Simplicity is half the brief. A director LLM turns one sentence into a full panel script (characters with fixed looks, 4 to 6 panels, dialogue and a motion note per shot), so the input can stay a single line. Everything else is optional and sits behind it.",
        media: [
          { src: ui("home.jpg"), caption: "The first screen today, with a Mage key connected" },
          { src: m("ui-first-composer-filled.jpg"), caption: "The first version on 18 December" },
        ],
      },
      {
        id: "async",
        title: "Generations are submitted, then polled from the browser",
        date: "18 Dec",
        why: "Mage returns a request id and has no webhooks. Video takes minutes, and a Vercel function should not hold a connection that long. The server submits and returns the id; the browser polls with Mage's documented backoff (2 s for images, 5 s for video, ×1.5, capped at 15 s). A reload resumes any pending page or film from its stored id.",
      },
      {
        id: "director-speeds",
        title: "Two director speeds",
        date: "18 Dec",
        why: "The script is the first wait a user sees, so it runs on a faster model. The shot list is written during the minutes-long video wait, so it uses the strongest one.",
        facts: ["Script: about 14 s on the fast model against 29 s"],
      },
      {
        id: "no-accounts",
        title: "No sign-up before a first film",
        date: "18 Dec",
        why: "Projects live in the browser's local storage: the script, request ids and result URLs. Mage keeps results for 30 days. Removing sign-up from the path to a first result mattered more than syncing, and there is still no Koma account to create. Since 19 December the public deployment asks for a Mage API key before creating, because it has no gems of its own to lend; every example and shared film still opens without one.",
      },
      {
        id: "gems",
        title: "Gems are protected on the server",
        date: "18 Dec",
        why: "Every route validates and length-caps its input, models come from a server-side preset list, and the download proxy only serves mage.space. A deployment that lends its own gems needs an access code and reserves each job's estimate atomically against a shared allowance in Redis, once per operation id. The public deployment lends none: creating there runs on the visitor's own key.",
      },
      {
        id: "mock",
        title: "A mock Mage for building without gems",
        date: "18 Dec",
        why: "The Mage key returned 402 until a gem pack was bought. MAGE_MOCK swaps Mage for canned results with the same request shapes, so the interface was built and tested before the key worked and is still tested without spending.",
        media: [{ src: "/mock/frame-1.jpg", caption: "A canned keyframe from mock mode" }],
      },
      {
        id: "name",
        title: "The name is Koma",
        date: "18 Dec",
        why: "コマ means both a manga panel and a frame of animation, which is the whole product in one word. It was kept after a review that found two App Store apps called Koma and that the word is opaque to people who don't read manga. Inkreel and Panelplay were the alternatives.",
      },
    ],
  },
  {
    id: "models",
    title: "Choosing the models",
    intro:
      "Every candidate ran the same fixed script: five panels of a rain-soaked delivery chase. The docs suggested models; the outputs decided them.",
    decisions: [
      {
        id: "page-model",
        title: "The page is drawn by GPT Image 2.6",
        date: "18 Dec",
        why: "It gave the most dramatic inking and composition with every speech bubble lettered correctly. Nano Banana 3 was clean but flatter. Seedream and Mango ignored the black-and-white instruction and broke lettering.",
        facts: ["GPT Image 2.6: 161 gems, 60 s", "Nano Banana 3: 76 gems, 59 s", "Seedream 5.5 and Mango 4: 42 gems, 44 s"],
        media: [
          { src: m("page-gpt.jpg"), caption: "GPT Image 2.6 (chosen)", tall: true },
          { src: m("page-nano.jpg"), caption: "Nano Banana 3", tall: true },
          { src: m("page-seedream.jpg"), caption: "Seedream 5.5: colour, repeated bubble", tall: true },
          { src: m("page-mango.jpg"), caption: "Mango 4: colour, unreadable bubble", tall: true },
        ],
      },
      {
        id: "one-image",
        title: "The page is one image, not panels laid out in code",
        date: "18 Dec",
        why: "One generation keeps line style, characters and lettering coherent and gives real manga composition with varied panel shapes. The per-panel route kept characters consistent but cost six calls, twice the gems and 2.5 times the wait, and still needed layout and lettering done blind in code.",
        facts: ["One image: 1 call, 161 gems, 60 s", "Per panel: 6 calls, 331 gems, about 150 s"],
        media: [
          { src: m("panels-sheet.jpg"), caption: "Per-panel route: a character sheet first" },
          { src: m("panels-1.jpg"), caption: "Then each panel on its own" },
          { src: m("panels-3.jpg"), caption: "No layout, no lettering" },
          { src: m("panels-4.jpg"), caption: "Five calls for five panels" },
        ],
      },
      {
        id: "edit-model",
        title: "Edits are made by Nano Banana 3 on an exact 2:3 canvas",
        date: "19 Dec",
        why: "The first test favoured GPT Image 2.6, but it had asked Nano Banana for a 2:3 canvas the page didn't match, which forced it to recompose the whole page. Retested fairly, with three edits chained on one page, Nano Banana left untouched panels near-identical while GPT Image 2.6 redrew them and lightened the page on every pass. The server now pads a page to exact 2:3 before its first edit. Redraw stays a separate action for a fresh take.",
        facts: [
          "Untouched panels after 3 edits: Nano SSIM 0.99, GPT 0.37 to 0.41",
          "GPT lightened the page by 8 to 10 levels",
          "Nano edit: 76 gems, about 30 s; GPT: 180 gems",
          "Checked in the app: 0.994 to 0.995",
        ],
        open: "One page and one run per setting. Nano made the blue scarf a muted purple-blue, so colour notes on a black-and-white page are its weakest case.",
        media: [
          { src: m("edit-retest-grid.jpg"), caption: "Three chained edits per model: grin and line, lantern, blue scarf", wide: true },
          { src: m("edit-retest-closeups.jpg"), caption: "The edited panels after the third edit", wide: true },
        ],
      },
      {
        id: "versions",
        title: "Every version of a page is kept",
        date: "18 Dec",
        why: "Each draw or edit adds a thumbnail and owns its own film. A failed edit is removed and the previous page comes back with the reason, so nobody ends up on a broken state.",
      },
      {
        id: "one-generation",
        title: "The film is one multi-shot generation, not a clip per panel",
        date: "18 Dec",
        why: "Reference-to-video models take every keyframe and a shot-by-shot prompt and return one clip with cuts, consistent characters, voices and score. A clip per panel needs N jobs, stitching and separate audio per clip, and on Mage's first-frame models a first frame cannot be combined with reference images, so shots could not share a character reference.",
        media: [
          { src: m("multi-cherry-2-pro-15s-1080p.mp4"), caption: "One generation: five shots, one soundtrack" },
          { src: m("shot-happywan-5s-1080p.mp4"), caption: "One shot from its keyframe (HappyWan)" },
        ],
      },
      {
        id: "video-model-first",
        title: "Cherry beat Melon Pro in the first video bake-off",
        date: "18 Dec",
        why: "Cherry 2 gave five clean shots in page order, designs matching the page and every prompted line voiced. Melon Pro, the anime-tuned model, drew more loosely, let characters drift and misread one shot entirely.",
        facts: ["Cherry 2 10 s 480p: 1,050 gems, 76 s", "Melon Pro 10 s 540p: 552 gems, 223 s"],
        media: [
          { src: m("film-from-page-cherry2.mp4"), caption: "Cherry 2" },
          { src: m("film-from-page-melon.mp4"), caption: "Melon Pro" },
        ],
      },
      {
        id: "cherry-pro",
        title: "Cherry 2 Pro at 1080p was the first default final",
        date: "18 Dec",
        why: "Animating from keyframes, Cherry 2 Pro gave a clean cel look, in-between shots, lip movement and all four lines. Seedance 2.5 was near-identical at the same price. Cherry 2 and Magi 2 kept the same structure for far less, so they became the draft model and a picker option rather than the default.",
        facts: [
          "Cherry 2 Pro 15 s 1080p: 12,803 gems, 311 s",
          "Seedance 2.5: 12,803 gems, 310 s",
          "Cherry 2 720p: 3,375 gems, 126 s",
          "Magi 2 1080p: 1,800 gems, 236 s",
        ],
        open: "Motion quality is a judgement on the videos themselves; stills cannot show it. On 19 December the default moved to Muse Video 2; Cherry 2 Pro stays in the picker.",
        media: [
          { src: m("multi-cherry-2-pro-15s-1080p.mp4"), caption: "Cherry 2 Pro 1080p (the first default)" },
          { src: m("multi-seedance-2.5-15s-1080p.mp4"), caption: "Seedance 2.5 1080p" },
          { src: m("multi-cherry-2-15s-720p.mp4"), caption: "Cherry 2 720p" },
          { src: m("multi-magi-2-15s-1080p.mp4"), caption: "Magi 2 1080p (in the picker)" },
        ],
      },
      {
        id: "muse",
        title: "Muse Video 2 is the default film model",
        date: "19 Dec",
        why: "The public video arenas put Meta's Muse Video 2 at or near the top, and our bake-off had never tried it, nor HappyWan or PixVerse V7 as whole films. Four models rendered the same keyframes and shot plan as the Cherry 2 Pro film. Every one voiced all four lines; Muse moved the most, came back in under two minutes, and cost about a third as much. AJ watched them side by side and chose Muse.",
        facts: [
          "Muse Video 2 720p: 1,800 gems for 15 s",
          "Cherry 2 Pro: 5,198 at 720p, 12,803 at 1080p",
          "Arena image-to-video #1: 1,580",
          "Motion: Muse 23.7, Cherry 10.4",
        ],
        open: "One action scene. Acting and lip sync on a quiet scene are untested, and Muse renders 720p only.",
        media: [
          { src: m("film-screen.mp4"), caption: "Same keyframes and shot plan, five models, 720p", wide: true },
          { src: m("muse-video-2.mp4"), caption: "Muse Video 2 (unmute for voices)" },
          { src: m("multi-cherry-2-pro-15s-1080p.mp4"), caption: "Cherry 2 Pro, the previous default" },
        ],
      },
      {
        id: "per-shot-models",
        title: "Single-shot models were tested and not used",
        date: "18 Dec",
        why: "Eight first-frame models animated the same keyframe for five seconds. Some moved well (HappyWan, PixVerse), but each was one shot: a film would need five jobs, stitching and audio glued across cuts. Others held a static pose, drifted to a different setting or cut to an invented shot.",
        media: [
          { src: m("shot-keyframe.jpg"), caption: "The keyframe every model started from" },
          { src: m("shot-happywan-5s-1080p.mp4"), caption: "HappyWan: large pose changes, 1,500 gems" },
          { src: m("shot-pixverse-7-5s-1080p.mp4"), caption: "PixVerse 7: large pose changes, 1,067 gems" },
          { src: m("shot-lemon-2-5s-1080p.mp4"), caption: "Lemon 2: moderate motion, 2,226 gems" },
          { src: m("shot-melon-pro-5s-1080p.mp4"), caption: "Melon Pro: background drifts, 709 gems" },
          { src: m("shot-wan-3-5s-1080p.mp4"), caption: "Wan 3: holds, then an invented cut, 1,680 gems" },
          { src: m("shot-plum-5s-2K.mp4"), caption: "Plum 2K: mostly static, 780 gems" },
          { src: m("shot-minimax-h3-5s-768p.mp4"), caption: "MiniMax-H3: static with effects, 345 gems" },
        ],
      },
      {
        id: "quality-over-cost",
        title: "Generation quality over gem cost",
        date: "18 Dec",
        why: "The brief judges generation quality, and the account held about 300,000 gems, so models were compared at their best resolution, not their cheapest. Cost is still shown before every spend, and a cheap draft exists for checking. The 19 December default, Muse Video 2, was picked the same way, by watching the films; it also costs less and renders 720p only.",
      },
      {
        id: "length",
        title: "Three seconds a shot",
        date: "18 Dec",
        why: "Two seconds a shot was too rushed for dialogue. Film length is now three seconds a shot, snapped to what the model accepts: 10, 15 or 20 seconds.",
      },
    ],
  },
  {
    id: "anime",
    title: "Making it move like anime",
    intro:
      "The first films looked like a still drawing being slid around. Most of the work after the bake-off went into why, and into rules that hold for any scene, not just the test story.",
    decisions: [
      {
        id: "colour-key",
        title: "Never animate the black-and-white page directly",
        date: "18 Dec",
        why: "The video model copies whatever its reference shows. From the black-and-white page it made a mostly grey film, and no prompt wording changed that. A colourised page gave colour, but the drawn sound effects came back as on-screen text. A colour key with every bubble and sound effect removed fixed both.",
        media: [
          { src: m("film-from-page-cherry2.mp4"), caption: "From the inked page: grey, flat" },
          { src: m("film-colour-page.mp4"), caption: "From a coloured page with lettering" },
          { src: m("storm-colour-key.jpg"), caption: "Colour key: no bubbles, no sound effects", tall: true },
          { src: m("film-colour-key.mp4"), caption: "From the colour key" },
        ],
      },
      {
        id: "keyframes",
        title: "Animate from anime keyframes, not from the page",
        date: "18 Dec",
        why: "AJ's review of the first films: \"flash style artifact movement on otherwise still image.\" Given inked manga art and told to keep it exactly, the model slides and scales the drawing instead of animating it. Each panel is now redrawn as a clean 16:9 anime frame (cel shading, painted background, no lettering), and the prompt says what animation is: pose changes, follow-through, a moving camera, no sliding layers.",
        facts: ["Five keyframes: 380 gems, about 60 s in parallel", "2720×1530 each"],
        media: [
          { src: m("kf-1.jpg"), caption: "Keyframe 1" },
          { src: m("kf-2.jpg"), caption: "Keyframe 2" },
          { src: m("film-from-page-cherry2.mp4"), caption: "Before: animated from the page" },
          { src: m("multi-cherry-2-pro-15s-1080p.mp4"), caption: "After: animated from keyframes" },
        ],
      },
      {
        id: "no-instants",
        title: "Keyframes show the scene and the pose, never an instant",
        date: "18 Dec",
        why: "In the best film, splashes drawn along the ledge stayed frozen while the runner ran past them. A video model treats everything in its reference as scenery. Rewording the shot to say splashes burst and fall back did nothing; removing them from the keyframe did. Keyframes now leave out splashes, sparks, debris, dust and motion blur, and the film prompt asks for those effects instead.",
        facts: ["Drawn splashes + free text: frozen", "Drawn splashes + shot plan: still frozen", "No splashes + shot plan: splash appears at a footfall and is gone"],
        media: [
          { src: m("splash-drawn.jpg"), caption: "Keyframe with splashes drawn on the ledge" },
          { src: m("splash-none.jpg"), caption: "Keyframe with no transient effects" },
          { src: m("splash-freetext.mp4"), caption: "Drawn splashes, free-text direction" },
          { src: m("splash-plan.mp4"), caption: "Drawn splashes, shot plan" },
          { src: m("splash-states.mp4"), caption: "No drawn splashes, shot plan" },
        ],
      },
      {
        id: "shot-plan",
        title: "The director fills in a shot plan; code writes the prompt",
        date: "18 Dec",
        why: "The director returns JSON per shot: relative length, one camera move, the action as body mechanics, an inventory of everything else that moves with a life cycle, and at most one line. A shot cannot skip its staging or inventory because the schema rejects it, timings always add up because code scales them, and the director plans from the frames the video model will actually see.",
      },
      {
        id: "key-pose",
        title: "A keyframe is the key pose, not the first frame",
        date: "18 Dec",
        why: "A manga panel shows the peak of an action. Used as the opening frame, the shot has nowhere to go. Each shot now starts just before its key pose, reaches it, and carries on past it.",
      },
      {
        id: "staging",
        title: "Staging and direction are planning rules",
        date: "18 Dec",
        why: "In one take the runner ran off the end of the ledge into the air. The plan must now say what surface a character is on, which way they travel and where they end up, and nobody leaves a surface without a named landing. Things travel the way they face, whoever flees moves away from the pursuer, and screen direction holds between shots. On the next take the runner stayed on the ledge.",
        media: [{ src: m("staged.mp4"), caption: "The staged take: she stays on the ledge" }],
      },
      {
        id: "shot-rules",
        title: "The shot list follows what the research turned up",
        date: "18 Dec",
        why: "Describe what changes rather than what the keyframe shows, one action and one camera move a shot, write the body mechanics (anticipation, contact, follow-through, held pose), time every beat, hard cuts, one line of dialogue a shot, and never \"subtle\", \"gentle\" or \"parallax\".",
      },
      {
        id: "generalise",
        title: "Checked on scenes unlike the tuning story",
        date: "18 Dec",
        why: "Rules tuned on one story can overfit it. The whole pipeline ran on three new ideas exactly as the app runs them: a crowded comedy chase with an animal, a quiet two-person conversation, and a vehicle chase at scale. AJ's verdict: \"these look much better.\" They are now gallery examples.",
        media: [
          { src: "/gallery/market/film.mp4", caption: "The Last Dumpling: a crowded chase with a raccoon" },
          { src: "/gallery/quiet/film.mp4", caption: "One Umbrella, Two Roads: a quiet conversation" },
          { src: "/gallery/chase/film.mp4", caption: "Rust Against Giants: a vehicle chase at scale" },
        ],
      },
    ],
  },
  {
    id: "control",
    title: "Control before the expensive step",
    intro:
      "A keyframe costs 76 gems and a 15-second final from about 1,800 on Muse Video 2 to about 12,800 on Cherry 2 Pro at 1080p. Every control point is placed where mistakes are still cheap to fix, and one click still runs straight through.",
    decisions: [
      {
        id: "storyboard-first",
        title: "An editable storyboard before any art",
        date: "18 Dec",
        why: "The script appears as a storyboard: framing, action, dialogue and movement per panel, reorder, add, delete. Editing is free; only drawing costs gems. After the page exists, Redraw becomes \"Redraw with your changes\" when the storyboard no longer matches the page.",
        media: [
          { src: ui("storyboard.jpg"), caption: "The storyboard editor" },
          { src: m("ui-first-storyboard.jpg"), caption: "The first version" },
        ],
      },
      {
        id: "panel-click",
        title: "Click a panel to change just that panel",
        date: "18 Dec",
        why: "Panels are found from the page's own pixels: flood the paper inward from the edge, and whatever the flood cannot reach is a panel. It runs in the browser in milliseconds, costs nothing and is exact, where a vision model would be slow and approximate. The edit names the panel by position and bounds; only that panel changes.",
        media: [
          { src: ui("panel-select.gif"), caption: "Selecting a panel targets the edit" },
          { src: m("panel3-before.jpg"), caption: "Before an edit aimed at panel 3", tall: true },
          { src: m("panel3-after.jpg"), caption: "After: only panel 3 changed", tall: true },
        ],
      },
      {
        id: "review-shots",
        title: "The shot plan is visible and editable",
        date: "18 Dec",
        why: "AJ asked for the motion to be described where the user can see it. \"Review shots first\" pauses after the keyframes: each shot shows its keyframe beside its camera, action, what else moves and the spoken line, all editable. A single keyframe can be redone there for 76 gems; a failed redo puts the old frame back.",
        media: [{ src: ui("shot-review.jpg"), caption: "Shot review" }],
      },
      {
        id: "reuse",
        title: "Retakes reuse what already exists",
        date: "18 Dec",
        why: "Keyframes are reused when the format is unchanged and the plan when the language is unchanged, so a retake pays only for the render and keeps the user's edits. Changing model, language or resolution never repaints frames.",
      },
      {
        id: "costs",
        title: "Costs are shown before they are spent",
        date: "18 Dec",
        why: "Mage publishes prices only for default settings, so estimates come from what Mage actually charged per second by model and resolution. Buttons show the price, the header shows the gem balance, and a whole-story run lists every page's price before asking.",
        media: [{ src: ui("film-options.jpg"), caption: "Film options with the estimate" }],
      },
      {
        id: "draft",
        title: "A cheap draft before the final",
        date: "18 Dec",
        why: "Paying for a retake of a film that finished but is wrong was the most common complaint in competitor reviews. A draft is Cherry 2 at 480p, the same family as the final and the fastest in the bake-off. It checks staging, cut order and dialogue; the interface says it does not predict the final's motion. Since Muse Video 2 became the default, a final costs about what a draft does, so the draft is offered only when it is under half the final's price.",
        facts: ["Draft: about 1,600 gems for 15 s", "Cherry 2 Pro final: about 12,800", "Muse final: about 1,800"],
        open: "No draft and final have been rendered from the same plan to measure how well one predicts the other.",
      },
      {
        id: "two-takes",
        title: "Two takes is an option, off by default",
        date: "18 Dec",
        why: "The same plan submitted twice lets the user pick the better take, but it doubles the render cost, so it is a choice and not the default.",
      },
      {
        id: "stop-optional",
        title: "Stopping on the director's doubts is a setting, off by default",
        date: "19 Dec",
        why: "After keyframes, the director lists what it doubts. Any doubt used to stop the film. On a real three-page story it flagged two or three small things on every page, so \"Animate the story\" stopped three times and rendered nothing. Asking for a film now makes a film; the flags are kept with the shots to read afterwards.",
      },
      {
        id: "note-routing",
        title: "A note about the story is not an image edit",
        date: "19 Dec",
        why: "Every note under a page went to the image model with \"change only this\". That works for \"make her jacket red\" and cannot work for \"don't show the budgies so early\": three such notes cost 180 gems each and came back with the birds painted out and the reveal line still there. The director now reads the note first: a look note is painted, a story note rewrites the storyboard and draws a fresh page.",
      },
      {
        id: "editor-note",
        title: "An editor's note for the whole storyboard",
        date: "19 Dec",
        why: "A storyboard could only be changed one field at a time. A note on the whole page (\"keep it a mystery until the last panel\") makes the director rewrite every panel and keep the cast. It costs nothing, and the previous storyboard is kept so the rewrite can be undone.",
      },
      {
        id: "confirm",
        title: "Decisions are asked in the app, not in a browser alert",
        date: "19 Dec",
        why: "Removing a page or animating a story used the browser's confirm box. The app's own dialog lists every page with its length and price, the total and the time, and Cancel holds focus so a stray Enter never spends gems.",
        media: [{ src: ui("confirm-dialog.jpg"), caption: "The app's confirm dialog" }],
      },
    ],
  },
  {
    id: "checking",
    title: "Checking the result",
    intro: "A film can finish without an error and still be wrong. Koma checks every take and leads each problem back to the shot that caused it.",
    decisions: [
      {
        id: "check",
        title: "Every finished take is checked by ear and by eye",
        date: "18 Dec",
        why: "Ear: the audio is transcribed and compared with the planned lines, because a film can drop a line silently. Eye: the browser samples four frames per shot into a strip, and a vision model checks each strip against a list of common AI video mistakes (wrong direction, leaving a surface, broken anatomy, identity drift, frozen elements, on-screen text). It flagged the wrong-way motorcycle in the vehicle chase.",
        facts: ["5 gallery films: 16 flags", "2 of 7 dialogue flags real; 5 were mishearings"],
        open: "The frame flags vary between runs and were not verified one by one.",
        media: [
          { src: ui("check-flags.jpg"), caption: "Check results on a finished take" },
          { src: m("chase-cuts.jpg"), caption: "Frames either side of each cut in the vehicle chase", wide: true },
        ],
      },
      {
        id: "advise",
        title: "The check advises and never retakes by itself",
        date: "18 Dec",
        why: "A retake costs as much as the film, so the user decides. A flag opens the shot review on the shot it names with the problem beside its fields, and dialogue flags show what the transcriber heard, because a flagged line is often a mishearing the user can judge in a second.",
      },
      {
        id: "browser-frames",
        title: "Frames are sampled in the browser",
        date: "18 Dec",
        why: "A serverless function has no video decoder, and five small strips are far lighter to send than the film.",
        media: [{ src: m("market-cuts.jpg"), caption: "Frame pairs either side of each matched cut", wide: true }],
      },
      {
        id: "animatic",
        title: "The wait shows the plan",
        date: "18 Dec",
        why: "A render takes several minutes. Instead of a static card, the keyframes play as timed stills with each line as a caption, cut where the plan cuts. Waits show honest states and a clock, not a fake progress bar.",
        media: [{ src: ui("animatic.gif"), caption: "Keyframes playing as an animatic during the render" }],
      },
      {
        id: "examples",
        title: "Gallery examples open as full projects",
        date: "18 Dec",
        why: "Quality should be visible before anyone waits or pays. Each gallery film carries its storyboard, keyframes, shot plan and check result, opens at no cost, and disables every generating action. Where a plan was rebuilt rather than recovered, it says so.",
        media: [
          { src: "/gallery/storm/poster.jpg", caption: "Last Letter, Lightning Run" },
          { src: "/gallery/market/poster.jpg", caption: "The Last Dumpling" },
          { src: "/gallery/barista/poster.jpg", caption: "First Cup, First Spark" },
        ],
      },
    ],
  },
  {
    id: "sound",
    title: "Sound, voices and subtitles",
    intro: "Voices come from the same generation as the picture, so most of these decisions are about keeping lines heard, timed and consistent.",
    decisions: [
      {
        id: "sound-on",
        title: "Films play with sound",
        date: "18 Dec",
        why: "Every player was muted, left over from when a film could start on its own. Each play now starts from a tap, which browsers allow with sound, and a test fails if the muted attribute returns.",
      },
      {
        id: "voice-per-character",
        title: "Each character has a written voice",
        date: "18 Dec",
        why: "The script gives each character a short voice (age, pitch, texture, pace), editable on the cast card and sent to the video model. A voice is not drawn, so changing it never marks the page out of date.",
      },
      {
        id: "line-time",
        title: "Every line gets the time it takes to say",
        date: "18 Dec",
        why: "In the gallery films, voiced lines ran at 2 to 2.8 words a second. A line is allowed 0.6 s plus 2.5 words a second, and code moves half seconds from shots with time to spare until every line fits. The review warns when an edit breaks it.",
      },
      {
        id: "voice-sample",
        title: "Hear a voice before paying for a film",
        date: "19 Dec",
        why: "The first time anyone heard a voice was in a 12,800-gem film. \"Sample\" speaks one of the character's own lines for 19 gems. A kept sample is saved on Mage as an audio reference and the film is voiced from that clip, so the same character sounds the same on every page.",
        facts: ["Sample: 19 gems, 5 s", "Test film pitch near the sample: 348 Hz against 314 Hz", "Same character without a sample: 271 Hz and 198 Hz in one film"],
        open: "Pitch is a crude measure; nobody has compared them by ear yet.",
        media: [{ src: ui("voice-sample.jpg"), caption: "A cast card with its voice sample" }],
      },
      {
        id: "languages",
        title: "Voices in five languages",
        date: "18 Dec",
        why: "Japanese voices were one of AJ's first asks. The film can be voiced in English, Japanese, Korean, Spanish or French; keyframes are reused when only the language changes, and subtitles use the page's wording.",
        media: [{ src: m("japanese.mp4"), caption: "The storm film voiced in Japanese (unmute to hear)" }],
      },
      {
        id: "subtitles",
        title: "Subtitles are timed by a text track and drawn by the page",
        date: "18 Dec",
        why: "Lines are already in the shot plan, so a cue is a line shown for its shot, on the matched cuts. Chrome's own captions sat a third of the way up the player after its control bar hid, so the page draws the line itself at the same size and height as the burned-in copy.",
        media: [{ src: ui("subtitles.jpg"), caption: "A page-drawn subtitle" }],
      },
      {
        id: "burn-in",
        title: "Burning in subtitles happens in the browser",
        date: "18 Dec",
        why: "Vercel has no ffmpeg. The browser decodes the film, draws each line on its frames and re-encodes it with WebCodecs, copying the sound untouched. It is free and needs no server.",
        facts: ["15 s 720p film: about 5 s to burn in", "6 Mbps out against 2.6 Mbps in"],
      },
    ],
  },
  {
    id: "style",
    title: "Style",
    intro: "",
    decisions: [
      {
        id: "style-cards",
        title: "A style is a picture and a plain name",
        date: "18 Dec",
        why: "Shonen, shojo and seinen mean nothing to someone who does not read manga. Each style is a card with one character drawn in it, a plain name (\"Bold action\", \"Soft and sweet\", \"Gritty and real\", \"Painted colour\") and the manga term in small type.",
        media: [
          { src: ui("styles.jpg"), caption: "Style cards" },
          { src: "/styles/shonen.jpg", caption: "Bold action (shonen)" },
          { src: "/styles/shojo.jpg", caption: "Soft and sweet (shojo)" },
          { src: "/styles/seinen.jpg", caption: "Gritty and real (seinen)" },
        ],
      },
      {
        id: "own-style",
        title: "Upload any picture to use its style",
        date: "18 Dec",
        why: "The director reads how a picture is drawn, never what it shows, and writes the same two art directions a preset has. The page model also gets the picture itself, because words alone lose too much of a style. A woodblock print gave a storm page with its grain, hatching and indigo palette and none of its boats.",
        facts: ["180 gems, against 161 for a page with no picture", "Read and drawn in 76 s"],
        media: [{ src: m("ukiyo-page.jpg"), caption: "The storm script in a style read from a woodblock print", tall: true }],
      },
    ],
  },
  {
    id: "characters",
    title: "Characters and stories",
    intro: "A single page was the brief. People asked for the same characters across pages, so the cast and the story grew around that one page without changing its default.",
    decisions: [
      {
        id: "cast-designer",
        title: "A design sheet holds each character steady",
        date: "18 Dec",
        why: "Each character gets a card and a three-view design sheet (76 gems), drawn from its look or from an uploaded photo or drawing. On upload a vision model first rewrites the look from the picture, so script, page and film all describe the character the sheet shows. Sheets go to the page, keyframe and video models as references.",
        media: [{ src: m("design-sheet.jpg"), caption: "A design sheet: three views on white" }],
      },
      {
        id: "sheet-not-character",
        title: "Sheets are references, not shared Mage characters",
        date: "18 Dec",
        why: "On one shared demo account, Mage characters would pile up with handle collisions and nothing to clean them up, while plain references work on every model. Once people could connect their own Mage account, saving to Mage became the right call for them.",
      },
      {
        id: "character-details",
        title: "A character is more than a look",
        date: "19 Dec",
        why: "Nothing told the director who a character was. Each can now have a role, a personality, an outfit kept apart from the face, and a height. Only the name is required; what the user writes is kept word for word. In the first real run the typed outfits replaced the clothes in the photos and the shorter character was drawn shorter.",
        media: [{ src: ui("character-dialog.jpg"), caption: "The character dialog" }],
      },
      {
        id: "redress",
        title: "The outfit is separate so it can change",
        date: "19 Dec",
        why: "When only the outfit has changed, \"Redress\" sends the old sheet as the reference with an instruction to keep the face, so a photo can be put in a described costume in one step.",
        open: "Whether Redress keeps a face as well as a fresh upload is untested on real models.",
      },
      {
        id: "cast-carries",
        title: "A cast carries on to the next page",
        date: "18 Dec",
        why: "\"Page 2\" and \"New story, same cast\" inherit every look, voice, sheet and style. The new scene opens on the storyboard, so nothing is spent until it is approved. The director gets the last page in full and earlier pages as a line each. In a test, page 2 continued the story unprompted and the characters' details matched.",
      },
      {
        id: "long-ideas",
        title: "An idea can be long",
        date: "19 Dec",
        why: "The limit was 600 characters. It is now 6,000, the box grows, the director follows a detailed idea instead of paraphrasing it, and Enter breaks the line so writing a story never buys a page by accident.",
      },
      {
        id: "multi-page",
        title: "A story can be planned as up to six pages",
        date: "19 Dec",
        why: "The default stays one page and one film, as the brief asks. With more, the director splits the telling into pages first, page 1 lists the whole cast, every character gets a sheet before any page is drawn, and each page is written with the plan and the pages before it in view.",
      },
      {
        id: "story-panel",
        title: "The story has a panel of its own",
        date: "19 Dec",
        why: "Story actions sat above one page's title and read as part of that page. They now live in a bordered \"The whole story\" panel: the cover and pages with where each stands, then Open, Make and Download. A row of Cast, Storyboard, Page, Film steps under each page shows the order a scene is made in.",
        media: [
          { src: ui("story-panel.jpg"), caption: "The whole story" },
          { src: ui("steps.jpg"), caption: "The steps under a page" },
        ],
      },
      {
        id: "keep-going",
        title: "The director suggests where the story goes",
        date: "19 Dec",
        why: "Under a finished page, \"Keep going\" offers a continuation, a complication and a quieter moment. Picking one puts it in the box to edit. It is one small free request.",
        media: [{ src: ui("keep-going.jpg"), caption: "Keep going" }],
      },
      {
        id: "animate-story",
        title: "A story is animated in one go",
        date: "19 Dec",
        why: "\"Animate the story\" and \"Draft the story\" run every drawn page, three at a time to stay inside Mage's 20 jobs in flight, so a three-page story takes about as long as one page. Each page keeps its own film because one generation is 15 seconds.",
      },
      {
        id: "pdf",
        title: "The manga downloads as one PDF with a generated cover",
        date: "19 Dec",
        why: "\"Make a cover\" letters the title over an illustration drawn from the sheets and the style. The PDF is written in the app: a JPEG goes into a PDF untouched, so pages keep full quality and no library is needed.",
      },
      {
        id: "whole-film",
        title: "The whole story is one video file",
        date: "19 Dec",
        why: "\"Whole film · MP4\" joins every page's film in the browser with WebCodecs, shifting each frame's time by the films before it and resampling the 32 kHz model audio to 48 kHz, which Chrome can encode.",
        facts: ["15 + 20 + 15 s → one 50.2 s 1080p file, 46 MB", "All eleven lines in order"],
      },
      {
        id: "story-player",
        title: "One story player with every film in view",
        date: "19 Dec",
        why: "The player made a new video element per film and relied on autoplay. It is now one player told to play the next film when one ends, with a start button if the browser refuses, and a strip of every film with the current one marked.",
      },
    ],
  },
  {
    id: "accounts",
    title: "Accounts, sharing and export",
    intro: "",
    decisions: [
      {
        id: "share-links",
        title: "Share links carry their own data",
        date: "18 Dec",
        why: "The project is compressed into the URL fragment, so there is no database to run and the fragment never reaches a server. The showcase page only renders media hosted on mage.space.",
        open: "The links are long and the media lasts 30 days. Short links need a database.",
        media: [{ src: ui("showcase.jpg"), caption: "A shared film" }],
      },
      {
        id: "mage-signin",
        title: "Your Mage key is the sign-in",
        date: "19 Dec",
        why: "A cast that outlives one browser needs somewhere to live, and Mage has no sign-in for other apps. \"Connect Mage\" checks the key and seals it (AES-256-GCM) in an HttpOnly cookie; Koma never writes it down. The library is keyed by a hash of the key, so the same key opens the same library anywhere. A guest can still open every example and shared film.",
        media: [{ src: ui("connect.jpg"), caption: "Connect Mage" }],
      },
      {
        id: "pay-own-way",
        title: "A connected account pays its own way",
        date: "19 Dec",
        why: "Every Mage call runs on the person's key, so it draws on their gems, needs no access code and skips the shared allowance. Characters can be saved to their Mage account, where portraits last for good instead of 30 days.",
      },
      {
        id: "byo-key",
        title: "The public deployment is bring-your-own-key",
        date: "19 Dec",
        why: "Production said \"View only\" and offered no way out: lending the deployment's gems needs a shared allowance in a store it never had, and the Connect Mage button was hidden with it. A deployment without that allowance now asks for the visitor's Mage API key in the header, on the main button and from any generate request, and every generation is paid from their gems. No store, gem cap or access code is needed. The access-code demo still works where a store is configured.",
        facts: [
          "Checked on production with a connected key, 19 Dec",
          "Page 161 gems, five keyframes 380, 15 s film 1,800",
          "Keyframes 78 s, shot plan 30 s, film 115 s",
        ],
        media: [
          { src: ui("guest-home.jpg"), caption: "What a guest sees first" },
          { src: ui("guest-connect.jpg"), caption: "The connect dialog without a store" },
        ],
      },
      {
        id: "sync",
        title: "Scenes sync, and the newest copy wins",
        date: "19 Dec",
        why: "Where a store is configured, each project is saved whole in a Redis hash per account. Every change stamps the project, so two devices cannot undo each other; changes are batched every two seconds per scene, and a removal leaves a dated marker so another device drops its copy.",
        open: "The public deployment has no store, so scenes there stay in the browser that made them. Pages and films are still Mage results and expire after 30 days; keeping them needs storage of Koma's own.",
      },
      {
        id: "export",
        title: "Every piece comes out on its own",
        date: "18 Dec",
        why: "Export lists each panel cut from the page, each anime frame, each shot as a clip with sound, the subtitles as SubRip and a zip of everything with the storyboard and plan as JSON. All of it is made in the browser, so it costs nothing.",
        facts: ["Storm example: 19 files, five clips of 2.6 to 3.8 s"],
        media: [{ src: ui("export.jpg"), caption: "The export list" }],
      },
      {
        id: "phone",
        title: "The storyboard works on a phone",
        date: "18 Dec",
        why: "The storyboard was 15 px wider than a 390 px phone, clipping fields and delete buttons. On a phone each panel now starts as a few readable lines and opens when tapped.",
        media: [{ src: ui("phone-storyboard.jpg"), caption: "Storyboard at 390 px", tall: true }],
      },
      {
        id: "tab-title",
        title: "The tab title says when something is ready",
        date: "18 Dec",
        why: "Films take minutes and people switch tabs. A background tab announces a finished page, a review that is waiting, or a finished film.",
      },
      {
        id: "open-source",
        title: "The code is public under the MIT License",
        date: "19 Dec",
        why: "The reasons on this page are easier to check with the code, the prompts and the bake-off script beside them, so the repository is public at github.com/aj47/mage-manga-anime. Every commit was scanned for secrets first, and keys live only in environment settings. The copies of Mage's API documentation in docs/mage stay Mage's.",
      },
    ],
  },
];

export const notCopied =
  "Looked at in about 20 competing products and deliberately left out: editable speech-bubble layers, a chat agent, and one clip per shot. Each works against a single page and a single generation.";

export const openQuestions = [
  "How well the automatic check holds up on real films: 16 flags on five films, two of seven dialogue flags real, frame flags unverified.",
  "Whether Muse Video 2 holds up on a quiet dialogue scene: it was chosen on one action chase, and acting and lip sync were not compared.",
  "Whether a 480p Cherry 2 draft predicts a Cherry 2 Pro final well enough to decide on, for people who pick that model.",
  "Whether a described voice holds across shots: nothing has measured it.",
  "Scenes on the public deployment stay in one browser; following the account needs a store.",
  "A single shot of a finished film cannot be redone alone, because the film is one generation.",
];
