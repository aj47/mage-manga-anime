# Decisions

Running log of product and technical decisions for the Mage manga-to-anime assignment. Newest at the bottom. Open questions are listed first and move into the log once answered.

## Current design · 18 December 2026

**The page is also the player.** A panel selects a shot. A scrub highlights its source. Five bundled scenes can be played without signing in. New films search for persistent changes near planned cuts, compare adjacent references and refine each candidate at 24 Hz. Weak or ambiguous matches fall back to approximate timing. Merged gutters disable misleading hit targets while the numbered shot controls still work.

**Why it matters.** In three saved 15-second tests, equal spacing landed a median 0.75 seconds late. Sampling from the original plan mixed scenes in 8 of 15 strips. The matched timeline found all 12 manually labelled transitions at the reference frame and kept all 60 review samples inside the intended shot on those same films. These films informed the detector. This is a regression check using FFmpeg thumbnails. Browser decoding and independent productions still need validation. Run `pnpm test:cuts` to reproduce.

| Market shot 3 · planned samples | Same shot · observed cuts |
| --- | --- |
| ![Mixed chase and alley samples](docs/review/strip-planned.jpg) | ![Four chase samples](docs/review/strip-observed.jpg) |

**Protect the expensive decision.** A page freezes the storyboard and references used for its drawing. Edits trigger visual comparison before frame reuse. An uncertain read, a staging concern, missing dialogue or a fallback plan stops at the still preview. A corrected frame causes its surrounding shots to be replanned while manual fields survive. Animation still renders a single clip per take so the soundtrack stays continuous. The default is one Cherry 2 Pro 1080p take. A five-panel page, five frames and 15 seconds cost an estimated 13,351 gems combined. A new take using all the same frames costs about 12,810.

**Protect prior work.** Each frame and take gets a persisted operation ID before submission. Accepted sibling jobs survive a failure. A new render keeps older ones available for playback, export and restoration. A public reviewer sees a shared allowance after unlocking. The server reserves estimated gems once per operation. A live shared ledger and a fresh paid session still need separate validation.

**Measure deliberate choices.** Local studio stats use first page completion time, explicit favorites among first successful renders per page, creator-confirmed edit survival, and reported gems across completed jobs per kept take. Missing billing suppresses that ratio. There is no remote event collection. Examples and mock jobs are excluded.

## Open questions

- **How well does the automatic check hold up on real films?** On one existing film it caught a motorcycle riding the wrong way. Its false-alarm rate is unknown.
- **Does the quality difference justify the default in a limited demo?** Cherry 2 Pro at 1080p costs about 12,800 gems for 15 seconds; Magi 2 at 1080p costs 1,800.
- **Should share links be short?** They carry their data in the URL today. Short links need a database.
- **Is the name Koma staying?**

## 2026-12-18

**Brief.** Prompt → multi-panel manga page → refine or regenerate → cohesive anime video → preview and download both. Judged on generation quality and simplicity of the experience. Due within 48 hours.

**Mage API facts that shape the build** (from docs.mage.space, spec saved in `docs/mage/openapi.json`):
- Base `https://api.mage.space/v1`, bearer key, no CORS, so every call goes through our server.
- Every generation is `POST /v1/{architecture}/generate` → `202` with a `request_id`; poll `GET /v1/requests/{id}/status`. No webhooks. Images take seconds, video takes minutes.
- 20 generations in flight per account. Results live 30 days on Mage's CDN.
- Gems are charged on acceptance and refunded on failure. Cancelling does not refund.
- Media inputs are an https URL or a data URL, under the same field names on every model: `image`, `additional_images`, `first_image`, `last_image`.
- On Plum, Lemon, Melon, MiniMax-H3, Wan and PixVerse, first/last-frame mode and reference-image mode are mutually exclusive.

**Async jobs, polled from the browser.** Video takes minutes and Vercel functions should not hold a connection that long. The server submits and returns the `request_id`; the client polls a thin status route with the backoff Mage documents (2s image, 5s video, ×1.5, cap 15s). A page refresh resumes from the stored `request_id`.

**LLM director.** Mage has no text model. A director step (AJRouter, OpenAI-compatible, model `best`) turns one sentence into a panel script: characters with fixed visual descriptions, 4 to 6 panels with shot type, action, dialogue, and a motion prompt per shot. This is what lets the input stay a single line.

**Candidate models** (to be settled by the bake-off, not by the docs):
- Page/panels: Nano Banana 3 (precise edits, text, up to 14 references), GPT Image 2.6, Seedream 5.5, Mango 4 (consistent characters), Anima (anime-tuned, no image input).
- Video: Melon Pro (anime-tuned, first+last frame, 7 references), Cherry 2 Pro (Mage's top quality, 29 references, up to 30s), Seedance 2.5, Lemon 2 (single take up to 45s), Plum (audio on every clip).

**The page is one image.** One call to an image model draws the whole page from the script. A single generation keeps line style, characters and lettering coherent, and gives real manga composition with varied panel shapes. The alternative, one image per panel laid out in code with shared character references, gives per-panel control but a templated-looking grid, needs lettering placed blind, and costs 1 + N calls. `pnpm bakeoff panels` generates that alternative from the same script so the choice can be checked against results.

**Refining is an image edit, not a regeneration.** The current page goes back to the same model as the image input with the user's sentence, and the prompt tells it to change only that. "Make panel 3 a close-up" then leaves the other panels alone. Redraw is the separate action for a fresh take from the same script.

**Every version is kept.** Each draw or edit adds a thumbnail. A failed edit is removed and the previous page returns with the reason, so the user never ends up on a broken state. Each version owns its own film.

**The film is one generation, with the page as the reference.** Reference-to-video models (Cherry, Seedance) take the page as `image` and a shot-by-shot prompt, and return one clip with cuts, consistent characters, voices and sound. The alternative, animating each panel as a first frame and stitching, needs N video jobs, client or server stitching, and loses audio continuity across cuts. On Mage's frame-control models a first frame also cannot be combined with reference images, so per-panel shots could not share a character reference. `pnpm bakeoff shots` runs that alternative for comparison.

**The director reads the finished page before writing the shot list.** Image models drift from the script, and users edit the page. The video prompt is therefore written by a vision LLM looking at the actual page, with the script as context. If that call fails, a prompt built from the script alone is used.

**Two director speeds.** The script is the first wait the user sees, so it can run on a faster model (`DIRECTOR_SCRIPT_MODEL`, about 14s against 29s measured on 2026-12-18). The shot list is written during the minutes-long video wait and uses the strongest model.

**No database, no accounts.** Projects are stored in localStorage: script, request ids and result URLs. Mage keeps results for 30 days. A reload resumes any pending page or film from its request id. This removes sign-up from the path to a first result.

**Protecting the gems.** Inputs are length-capped and validated with zod on every route, models are picked from a server-side preset list, and the download proxy only serves `*.mage.space`. An optional `ACCESS_CODE` gates generation on the public link.

**Mock mode.** `MAGE_MOCK=1` swaps Mage for canned results with the same request shapes, so the interface could be built and tested before the key was active and without spending gems.

**Interface.** One input and one button to start. The page and the film sit side by side, sized so both fit one screen. While the page is drawn, the sheet shows the script as a storyboard, so the wait shows the story instead of a spinner. Waits show honest states (script, drawing, planning shots, animating) and a clock, not a fake progress bar.

**Working name: Koma** (コマ, the Japanese word for both a manga panel and a frame of animation). AJ's call.

## 2026-12-18, bake-off

One fixed script (five panels, shonen) run through every candidate. Outputs and prompts are in `bakeoff/out/index.html`.

**Page model: GPT Image 2.6 Sunburst at 2K, high quality.**

| Model | Gems | Seconds | Result |
| --- | --- | --- | --- |
| GPT Image 2.6 Sunburst | 161 | 60 | Most dramatic inking and composition, all lettering correct, adds restrained spot colour |
| Nano Banana 3 | 76 | 59 | Clean, fully black and white, all lettering correct, flatter composition |
| Seedream 5.5 | 42 | 44 | Ignored black and white, repeated one speech bubble |
| Mango 4 | 42 | 44 | Ignored black and white, one bubble too small to read |

**Edit model: the same GPT Image 2.6.** Asked to change one panel's expression and line, it changed exactly that and left the rest pixel-close (180 gems, 44s). Nano Banana 3 also made the change for 76 gems but re-rendered the whole page with harsher contrast, so edits would degrade over several rounds.

**Page as one image, confirmed.** The per-panel alternative (character sheet, then five panels with the sheet as reference) kept characters consistent but took 6 calls, 331 gems and about 150 seconds, against 1 call, 161 gems and 60 seconds, and it still needs layout and lettering done in code.

**Video model: Cherry 2.**

| Model | Settings | Gems | Seconds | Result |
| --- | --- | --- | --- | --- |
| Cherry 2 | 10s, 480p | 1050 | 76 | Five clean shots in page order, designs match the page, all prompted lines voiced |
| Melon Pro | 10s, 540p | 552 | 223 | Looser drawing, characters drift, one shot misread (the spirit swallows the heroine) |
| Cherry 2, coloured page with lettering | 10s, 480p | 1050 | 75 | Full colour, all four lines voiced, but drawn sound effects appear as on-screen text |
| Cherry 2, clean colour key | 10s, 480p | 1050 | 76 | Full colour, no text on screen. No dialogue in this run, because the bake-off gave the director the text-free key; the app gives it the lettered page |
| MiniMax-H3 | | | | Not run: clips stop at 8 seconds |

Cherry 2 costs about 105 gems a second at 480p, which makes the film the dominant cost of a session, so resolution and length are env settings (`VIDEO_RESOLUTION`, `VIDEO_MAX_SECONDS`).

**The film is made from a colour key, not from the page.** The video model copies whatever its reference shows. From the black-and-white page it made a black-and-white film, and no prompt wording changed that. From a colourised page it made a colour film, but drawn sound effects ("KRA-KOOM!") came back as on-screen text. So before animating, Nano Banana 3 turns the page into a colour key: fully coloured, every bubble and sound effect removed, layout untouched (76 gems, about 60 seconds). The video model gets the colour key; the director still reads the lettered page, which stays the source of truth for dialogue after edits. The key is kept with the page version, so animating again does not pay for it twice. Pages drawn in the Full colour style skip the colouring.

**The director's shot list was being cut off.** The first film lost its last line of dialogue because the reply hit the token limit. Cut-off replies are now rejected (the script-only prompt is used instead) and the limit is raised. The next film voiced all four lines.

**Cost of one session at these settings:** page 161, each edit 180, colour key 76, film 1050 (10 seconds at 480p). About 1,300 gems for a first film.

**Resolved: the Mage key returned 402 `payment_required` at first.** The API needs a paid gem pack or plan on the account. The app was built against the mock client until the key was activated later the same day.

## 2026-12-18, review with AJ

**Feedback on the first films:** "the movement looked weird, like it had flash style artifact movement on otherwise still image. Animation should be more like high quality studio anime." The cause is the reference: given inked manga art and told to keep it exactly as drawn, the video model slides and scales the drawing instead of animating it.

**Decision: animate from anime keyframes, not from the page.** Each panel is first redrawn as a clean 16:9 anime frame (cel shading, painted background, no lettering) by Nano Banana 3 with the page as its input. Five keyframes cost 380 gems and take about 60 seconds in parallel, at 2720x1530. This replaces the colour key, which only recoloured the manga drawing. The video prompt now also states what animation is (pose changes, follow-through, animated effects, moving camera) and forbids sliding layers.

**Decision: generation quality over gem cost.** The account now holds about 300,000 gems, so models are compared at their best resolution, not their cheapest.

**Scope AJ asked for, in his order of mention:**
- Cast designer: a card per character with a generated portrait, an editable look, and upload of a reference photo or drawing.
- Editable storyboard: change panels and dialogue after the script is written and before any art is drawn.
- Click a panel on the finished page to change just that panel.
- A gallery on the landing page and a share link per project.
- Film options: one-click animate by default, with advanced options for vertical 9:16, voice language (including Japanese), model, and resolution or upscaling.

**Fixed: blank page on 127.0.0.1.** Next's dev server blocks its own scripts for hosts other than `localhost` unless they are listed in `allowedDevOrigins`.

**Repository:** private, github.com/aj47/mage-manga-anime.

## 2026-12-18, second bake-off: keyframes

Same story, now animated from five anime keyframes (Nano Banana 3, 2720x1530). Outputs in `bakeoff/out/review2`.

**One multi-shot generation, all keyframes as references:**

| Model | Settings | Gems | Seconds to render | Result in stills and audio |
| --- | --- | --- | --- | --- |
| Cherry 2 Pro | 15s, 1080p | 12,803 | 311 | Clean cel look, adds in-between shots, lip movement, all four lines voiced |
| Seedance 2.5 | 15s, 1080p | 12,803 | 310 | Near-identical to Cherry 2 Pro, adds an insert shot of the letter |
| Cherry 2 Pro | 15s, 720p | 5,198 | | |
| Cherry 2 | 15s, 720p | 3,375 | 126 | Same structure, all four lines voiced |
| Magi 2 | 15s, 1080p | 1,800 | 236 | Same structure, all four lines voiced |

**One shot from its keyframe as first frame (5 seconds):**

| Model | Settings | Gems | Result in stills |
| --- | --- | --- | --- |
| HappyWan | 1080p | 1,500 | Large pose changes, the character tumbles through the leap |
| PixVerse 7 | 1080p | 1,067 | Large pose changes |
| Lemon 2 | 1080p | 2,226 | Moderate motion |
| Melon Pro | 1080p | 709 | Moves, but the background drifts to a different setting |
| Wan 3 | 1080p | 1,680 | Holds still, then cuts to an invented shot |
| Plum | 2K | 780 | Mostly a static pose |
| Plum Max | 768P | 540 | Static pose |
| MiniMax-H3 | 768p | 345 | Static pose with effects over it |

**Decision: one multi-shot generation on Cherry 2 Pro at 1080p, from keyframes.** It keeps characters, colour, voices and score continuous across cuts, and needs no stitching. Per-shot clips would need N jobs, stitching, and separate audio per clip. Motion quality itself is AJ's call from the videos; stills cannot show it.

**Verified in the app on a new story** (shojo, six panels): page 71s, six keyframes 69s, shot list 14s, 20-second 1080p film about 6.5 minutes. All three lines voiced.

**Film length is three seconds a shot**, snapped to what the model accepts (10, 15 or 20 seconds), up from two. Two seconds a shot was too rushed for dialogue.

**The shot list follows the rules the research turned up:** describe what changes rather than what the keyframe shows, one action and one camera move a shot, write the body mechanics (anticipation, contact, follow-through, held pose), time every beat, hard cuts, one line of dialogue a shot, and never "subtle", "gentle" or "parallax".

## 2026-12-18, product features

**One click stays the default; everything else is optional.** "Draw the page" runs straight through. "Storyboard first" stops after the script. Film options sit behind one chip that shows the current settings.

**Storyboard first.** The script appears as an editable storyboard before any art is drawn: framing, action, dialogue and movement per panel, reorder, add, delete. Editing is free; only drawing costs gems. After the page exists the same editor stays available, and the Redraw button turns into "Redraw with your changes" when the storyboard no longer matches the page (tracked by a fingerprint stored with each version).

**Cast designer.** Each character has a card: name, look, and a design sheet (three views on white, 76 gems). The sheet is drawn from the look, or from an uploaded photo or drawing. On upload, the look is first rewritten from the picture by a vision model, so the script, the page prompt and the film all describe the character the sheet shows. Uploads are shrunk in the browser to a 1280px JPEG data URL, which fits the 4.5 MB request limit and needs no upload storage.

**Sheets are passed as reference images, not saved as Mage Characters.** Mage has a Characters API with `@handle` mentions. It was not used: characters would accumulate on one shared account with handle collisions and nothing to clean them up, and plain references work across the page model, the keyframe model and the video model alike. Tested: a character built from an uploaded picture kept her distinguishing features on the drawn page.

**Click a panel to change it.** Panels are found from the page's own pixels: flood the blank paper inward from the page edge, and whatever the flood cannot reach is a panel (speech bubbles are enclosed, so they stay part of their panel). It runs in the browser in milliseconds, costs nothing and is exact. Asking a vision model for coordinates would be slow and approximate. A clicked panel becomes the target of the edit bar, and the instruction names the panel by position and bounds. Tested: only the targeted panel changed. Pages without clear gutters get no click targets and the text box still works.

**Film options.** Format (16:9 or 9:16), voice language (English, Japanese, Korean, Spanish, French), model, and resolution. The server validates them against the same list the interface renders. Keyframes are reused when only the model, language or resolution changes.

**Share links carry their own data.** The project is compressed into the URL fragment (`/s#d=...`), so there is no database to run, and the fragment never reaches a server. The link is long, and its media lives on Mage's CDN for 30 days. The showcase page only renders media hosted on `mage.space`.

**Gallery.** Two finished examples sit on the landing page, with media stored in the repo, so quality is visible before anyone waits. Each opens the same showcase page a share link does, and "Make your own" carries its idea back to the prompt box.

## 2026-12-18, generalising the film direction

**Feedback:** in the best film the runner ran off the end of a ledge into the air, and the splashes drawn along the ledge stayed frozen while she ran.

**Cause of the frozen splashes: they were in the keyframe.** A video model treats everything in its reference as scenery. Tested three ways on the same story, looking at the splash area frame by frame:

| Keyframes | Direction | Splashes along the ledge |
| --- | --- | --- |
| With drawn splashes | Free-text shot list | Frozen in place for the whole shot |
| With drawn splashes | Shot plan that says "splashes burst at each footfall and fall back" | Still frozen |
| No transient effects | Same shot plan | None on the ledge; a splash appears at a footfall and is gone |

Wording alone did not fix it; removing the effect from the reference did.

**Decision: keyframes show the scene and the pose, never an instant.** The keyframe prompt now leaves out anything that only exists for a moment (splashes, spray, debris, sparks, shattering glass, dust, impact flashes, motion blur) and keeps steady weather and light. The film prompt asks for those effects instead, so the video model animates them from nothing.

**Decision: the director fills in a shot plan, and code writes the prompt.** The director now sees the keyframes as well as the lettered page, and returns JSON per shot: relative length, one camera move, the action as body mechanics, an inventory of everything else that moves with a life cycle for each, and at most one spoken line. Code turns that into the prompt. This is what makes it general:
- A shot cannot skip its staging or its inventory, whatever the scene is, because the schema rejects it.
- Timings always add up to the clip length, since code scales and rounds them.
- The director plans from the frames the video model will actually see.
- With two lines on one panel, the director moved one to an earlier shot by itself, because the plan allows one line a shot and requires every line to be spoken.

**Decision: the keyframe is the key pose, not the first frame.** A manga panel shows the peak of an action. Used as the opening frame, the shot has nowhere to go. The prompt now says each shot starts just before its key pose, reaches it, and carries on past it.

**Staging rule.** The plan must say what surface a character is on, which way they travel and where they end up, and nobody leaves a surface unless the shot is a jump with a named landing. On the next take the runner stayed on the ledge.

**Checking it generalises.** `pnpm bakeoff story` runs the whole pipeline on a new idea exactly as the app does. Three scene types unlike the tuning story are being run: a quiet two-person conversation, a crowded comedy chase with an animal, and a vehicle chase at scale.

## 2026-12-18, review, control and checking

AJ's review of the three scene tests: "these look much better." He asked for the motion to be described by the LLM where the user can see it, and for a way to catch common AI mistakes, such as a motorcycle riding the wrong way in the vehicle chase.

**The shot plan is now a visible, editable step.** The film pipeline is keyframes, then plan, then render, and the plan is returned to the browser instead of being consumed on the server. "Review shots first" pauses there: each shot shows its keyframe beside its camera, action, what else moves, and spoken line, all editable. One click still runs straight through.

**A single keyframe can be redone during review.** A keyframe costs 76 gems and a film about 13,000, so the cheap step is where mistakes should be caught. A failed redo puts the old frame back.

**Retake and Edit shots reuse what exists.** Keyframes are reused when the format is unchanged, and the plan when the language is unchanged, so a retake pays only for the render and keeps the user's edits.

**Direction is a planning rule.** Things travel the way they face, whoever flees moves away from the pursuer in every shot, and screen direction holds from shot to shot unless a turn is shown.

**Every finished take is checked, by ear and by eye.**
- Ear: the film's audio is transcribed and compared with the lines the plan asked for, because a film can drop a line without any error. A line counts as heard when at least half its words appear, which tolerates misheard names. Skipped when the voices are not English.
- Eye: the browser samples four frames per shot into a strip, and a vision model is shown each strip with what the shot was meant to do and a short list of AI video mistakes: wrong direction, leaving a surface, broken anatomy, identity drift, frozen elements, on-screen text, a missing action.
- Frames are sampled in the browser because a serverless function has no video decoder, and five small strips are far lighter to send than the film.
- Tried on existing films at no gem cost: it flagged the wrong-way motorcycle, and the line matcher flagged the line the market film dropped. One film is not a measure of reliability.
- The check advises and never blocks or retakes by itself: a retake costs as much as the film, so the user decides.

**Two takes is an option, off by default.** The same plan is submitted twice and the user picks. It doubles the render cost, so it is a choice.

**Magi 2 is in the model picker.** 1,800 gems for 15 seconds at 1080p against 12,803 for Cherry 2 Pro, and comparable in stills.

**Costs are shown before they are spent.** Estimates come from what Mage actually charged on 2026-12-18 (per second by model and resolution), since the API publishes prices only for default settings. The header shows the gem balance.

**A character can be added on the first screen.** A picture and a name. The look is written from the picture, a design sheet is drawn, the story is written around the character, and the page waits for the sheet since it is drawn from it. A bug found in testing: the workspace's resume logic started the script before the look was ready, so the story ignored the character; the start-up is now guarded.

**The tab title announces a finished page, a review that is waiting, or a finished film** when the tab is in the background, since films take minutes.
