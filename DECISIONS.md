# Decisions

Running log of product and technical decisions for the Mage manga-to-anime assignment. Newest at the bottom. Open questions are listed first and move into the log once answered.

## Current design · 19 December 2026

**The page is also the player.** A panel selects a shot. A scrub highlights its source. Five bundled scenes can be played without signing in. New films search for persistent changes near planned cuts, compare adjacent references and refine each candidate at 24 Hz. Weak or ambiguous matches fall back to approximate timing. Merged gutters disable misleading hit targets while the numbered shot controls still work.

**Why it matters.** In three saved 15-second tests, equal spacing landed a median 0.75 seconds late. Sampling from the original plan mixed scenes in 8 of 15 strips. The matched timeline found all 12 manually labelled transitions at the reference frame and kept all 60 review samples inside the intended shot on those same films. These films informed the detector. This is a regression check using FFmpeg thumbnails. Browser decoding and independent productions still need validation. Run `pnpm test:cuts` to reproduce.

| Market shot 3 · planned samples | Same shot · observed cuts |
| --- | --- |
| ![Mixed chase and alley samples](docs/review/strip-planned.jpg) | ![Four chase samples](docs/review/strip-observed.jpg) |

**Protect the expensive decision.** A page freezes the storyboard and references used for its drawing. Edits trigger visual comparison before frame reuse. An uncertain read, a staging concern, missing dialogue or a fallback plan is flagged on its shot; stopping at the still preview on a flag is a setting, off by default. A corrected frame causes its surrounding shots to be replanned while manual fields survive. Animation still renders a single clip per take so the soundtrack stays continuous. The default is one Muse Video 2 take at 720p. A five-panel page, five frames and 15 seconds cost an estimated 2,341 gems combined (161 for the page, 76 a frame, 1,800 for the film). A new take using all the same frames costs about 1,800. On Cherry 2 Pro at 1080p, still in the picker, the same film costs about 12,810.

**Protect prior work.** Each frame and take gets a persisted operation ID before submission. Accepted sibling jobs survive a failure. A new render keeps older ones available for playback, export and restoration. On the public deployment a reviewer connects their own Mage API key and pays from their own gems. Where an access code and a shared store are configured instead, the server reserves estimated gems once per operation against a shared allowance; that ledger has not been validated live.

**Measure deliberate choices.** Local studio stats use first page completion time, explicit favorites among first successful renders per page, creator-confirmed edit survival, and reported gems across completed jobs per kept take. Missing billing suppresses that ratio. There is no remote event collection. Examples and mock jobs are excluded.

## Open questions

- **How well does the automatic check hold up on real films?** On the five gallery films it raised 16 flags. Of seven dialogue flags two are real and five are mishearings; the nine frame flags are unverified and vary between runs.
- **Does a described voice hold across shots?** Voices are sent to the video model, and nothing has measured the result.
- **Does Muse Video 2 hold up on a quiet dialogue scene?** It became the default on one action chase. Acting and lip sync were not compared, and it renders 720p only.
- **Does a 480p Cherry 2 draft predict a Cherry 2 Pro final well enough to decide on?** No pair has been rendered from the same plan yet. The draft is now offered only for Cherry 2 Pro and Seedance finals.
- **Should scenes follow the account on the public deployment?** It has no store, so scenes stay in the browser that made them.
- **Should share links be short?** They carry their data in the URL today. Short links need a database.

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

**Name: Koma** (コマ, the Japanese word for both a manga panel and a frame of animation). AJ's call, and kept on 2026-12-18 after a review: two App Store apps called Koma make AI manga and Komiko is close, and the word is opaque to people who do not know it. Inkreel and Panelplay were the alternatives considered.

## 2026-12-18, bake-off

One fixed script (five panels, shonen) run through every candidate. Outputs and prompts are in `bakeoff/out/index.html`.

**Page model: GPT Image 2.6 Sunburst at 2K, high quality.**

| Model | Gems | Seconds | Result |
| --- | --- | --- | --- |
| GPT Image 2.6 Sunburst | 161 | 60 | Most dramatic inking and composition, all lettering correct, adds restrained spot colour |
| Nano Banana 3 | 76 | 59 | Clean, fully black and white, all lettering correct, flatter composition |
| Seedream 5.5 | 42 | 44 | Ignored black and white, repeated one speech bubble |
| Mango 4 | 42 | 44 | Ignored black and white, one bubble too small to read |

**Edit model: the same GPT Image 2.6.** Asked to change one panel's expression and line, it changed exactly that and left the rest pixel-close (180 gems, 44s). Nano Banana 3 also made the change for 76 gems but re-rendered the whole page with harsher contrast, so edits would degrade over several rounds. *Superseded on 2026-12-19: this test asked Nano Banana for a 2:3 canvas the page did not match, and the GPT output it was compared with was later overwritten. A fair retest moved edits to Nano Banana 3; see "edits move to Nano Banana" below.*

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

## 2026-12-18, competitors and eight changes

AJ asked how equivalent products handle this, then asked for every suggestion that came out of it.

**What the survey found.** About 20 products were read from their own sites, docs and reviews; no generation was run in any of them. The closest are Mage's own Story Studio and Sidekick, MangaGen, Comik, Higgsfield Mangaka with its manual manga-to-anime recipe, Anifusion and MovieFlow. None of the pages read describes a panel that seeks the film, a timed animatic of stills, or a check of finished audio against the script (MovieFlow advertises a similar check). The complaints that recur are about money: paying to retry output that finished but is wrong, and small fixes that force a full regenerate.

**Draft first.** A draft is Cherry 2 at 480p: about 1,600 gems for 15 seconds against 12,800 for Cherry 2 Pro at 1080p. It is the same model family as the default final and the fastest to return in the bake-off (76 seconds for 10 seconds of film), and Mage's help recommends Cherry 2 for drafts. Magi 2 was the other candidate at 1,800 and 236 seconds. A draft checks staging, cut order and dialogue. It does not predict the final's motion, and the interface says so. The draft reuses the keyframes and the plan, leaves the chosen settings alone, and stays in the saved renders when the final replaces it.

**A flag leads back to the shot.** A flag used to replay the shot and stop there. Fix opens the shot review on the shot the flag names, with the problem beside its fields, and every other flag listed. Editing is free, and the retake can be a draft. The check also returns what the transcriber heard, shown under the dialogue flags, because a flagged line is often a mishearing and the user can judge it in a second.

**The wait shows the plan.** While a film renders, the keyframes play as timed stills with each spoken line as a caption, cut where the plan cuts. It replaces a static card for a wait of several minutes.

**Examples open as projects.** Each gallery film now carries what produced it: storyboard, keyframes, shot plan and the result of the check. Opening one costs nothing, and every generating action is disabled because the media is bundled with the app, not hosted on Mage. Market, Quiet and Chase carry the exact plan that rendered them, recovered from the bake-off prompts. Storm and Barista were rendered before plans were saved, so their plan is rebuilt from the storyboard and labelled as such.

**The saved checks are real output.** The frame review ran through the director on four frames a shot. The line matcher ran on a local Parakeet transcript of each film, because no transcription model is configured in this environment. Across the five films the checks raised 16 flags, nine on frames and seven on dialogue. Read against the transcripts, two dialogue flags are real: Market dropped "Out of the way!" and Storm's first line ran into the next shot. The other five are mishearings or a stutter ("'em" for "them", "Saparo" for "Sapporo", "M-my"). The frame flags were not verified one by one. The wrong-way motorcycle that an earlier run caught on Chase was not flagged this time, so the frame review varies between runs.

**A voice per character.** The script gives each character a short voice: age, pitch, texture, pace. It is editable on the cast card and sent to the video model for the characters who speak. A voice is not drawn, so changing one does not mark the page out of date and reaches the film without a redraw. Whether the video model holds a described voice across shots has not been measured.

**Every line gets the time it takes to say.** In the gallery films, voiced lines ran at 2 to 2.8 words a second after a short breath, so a line is allowed 0.6 seconds plus 2.5 words a second. When the plan arrives, code moves half seconds from the shots with the most to spare until each line fits, the same way it already makes the timings add up. The review shows the estimate beside each line and warns when an edit breaks it. Lines written without spaces are counted by character, which is a guess.

**Phone storyboard.** The storyboard screen was 15px wider than a 390px phone, which clipped dialogue fields and delete buttons. The cause was grid columns sized by the intrinsic width of their text fields. On a phone each panel now starts as a few readable lines and opens when tapped.

**Not copied.** Editable speech-bubble layers, a chat agent and one clip per shot. Each works against a single page and a single generation.

## 2026-12-18, sound, style pictures and subtitles

**Films play with sound.** Every player was muted, a leftover from when a film could start on its own. Each play now starts from a tap, which browsers allow with sound, so the attribute is gone and a test fails if it returns.

**A style is a picture and a plain name.** Shonen, shojo and seinen mean nothing to someone who does not read manga. Each style is now a card: one character drawn four ways with that style's own page prompt (GPT Image through Codex, `/public/styles`), a plain name ("Bold action", "Soft and sweet", "Gritty and real", "Painted colour") and the manga term in small type beneath. The workspace and share headers use the plain name.

**Subtitles are timed by a text track and drawn by the page.** The lines are already in the shot plan, so a subtitle is a line shown for the length of its shot, on the cuts the reviewer matched. The cues sit on the video as a native text track, which keeps time exactly. The first version let the browser draw them too, and Chrome lifted the first line above its control bar and left it there after the bar hid, a third of the way up the home player. The page now draws the line itself, 5% up from the bottom at 5.2% of the short side, the same fractions the burned-in copy uses. The page also decides when the control bar shows (paused, pointer moving over the film, keyboard focus), so it lifts the subtitle only for that long, and a film started from a button plays with no bar at all. In fullscreen only the video is visible, so there the browser draws both. The choice is kept in the browser and shared by every player. It starts on for a film voiced in another language, and that film is subtitled with the page's wording: the plan holds the translated line, so the page line is found by speaker, in order.

**Gallery subtitles are timed to the sound.** Plan timing is wrong where a film strays from its plan, and two gallery films do: Storm says "Special delivery" a shot late and Market never says "Out of the way!". Their subtitles are timed from the Parakeet transcripts and leave out the line that is not spoken. A user's film has no transcript with timings in this environment, so its subtitles follow the plan and will show a line the film dropped.

**Burning in happens in the browser.** Download with subtitles decodes the film, draws each line on its frames and encodes it again as H.264 with WebCodecs (Mediabunny), copying the sound untouched. A 15-second 720p film took about five seconds and came out at 6 Mbps against 2.6 for the source, so the second encode costs no visible detail. It needs no server, which matters on Vercel where there is no ffmpeg, and it is free. The copy stays on the page as a link, because a browser can refuse a download that starts seconds after the click. Burned-in text is white with a black edge at 5.2% of the short side, wrapped to even lines.

## 2026-12-18, a style of your own

**Upload a picture, get its style.** A fifth style card takes any picture. The director reads how it is drawn (never what it shows) and writes the same two art directions a preset has, one for the page and one for the film, so the style reaches every step that already takes a preset: script, page, keyframes, shot plan and film. The page model also gets the picture itself as its last reference, with an instruction to take the drawing style and nothing else. Words alone lose too much of a style, and the page is the anchor: keyframes are redrawn from the page and the film from the keyframes.

**Tested on a real page.** A woodblock print of a fishing village was read as "ukiyo-e woodblock print style, fine dark-indigo contour lines, flat colour blocks, weathered paper texture, indigo, rust-orange, ochre, cream palette". The storm script drawn from it came back in 76 seconds with the print's grain, hatching and palette and none of its boats or mountain (`pnpm bakeoff style <picture>`). It cost 180 gems, the price of an edit, against 161 for a page with no picture attached, and the interface shows that. Keyframes and a film in a custom style have not been rendered.

**The style travels with the request.** There is no database, so the directions are sent in place of a preset's id and the server keeps nothing. The picture is shrunk in the browser to 640px (about 150 KB) and kept with the scene in local storage, because a redraw needs it again. An edit does not: it works from the page. A share link carries only the word "custom".

**Not done.** Reading the style costs a director call and no gems. The directions cannot be edited by hand yet; the card shows what was read.

## 2026-12-18, exports

**Every piece comes out on its own.** The page and the film could be downloaded whole and nothing else. Export now lists each panel (cut from the page at full resolution along the detected gutters), each anime frame, each shot as a clip cut on the matched cuts with its sound, the subtitles as a SubRip file, and one zip of all of it with the storyboard, shot plan and settings as JSON. Panels, clips and the zip are made in the browser, so they cost nothing and work on Vercel. The zip is written by 60 lines of code with no compression, since pictures and films are already compressed. Checked on the storm example: 19 files, five clips of 2.6 to 3.8 seconds each starting on its first frame, all with sound.

**What can be redone today, and what cannot.** A panel: by an edit aimed at it, or a full redraw. A frame: one at a time, with a correction, in the shot review. A shot's plan: camera, action, line and length, in the shot review. The film: a retake, a draft or a second take. The one thing that cannot be redone alone is a single shot of a finished film, because the film is one generation; that is an open decision.

## 2026-12-18, the same characters across pages

**A cast carries on.** A scene was one page and its cast ended with it. Under a finished page, "Page 2" starts the next page of the same story and "New story, same cast" starts a separate one. Either way the new scene inherits every character's look and voice, the design sheet where there is one, and the style, including an uploaded one. It opens on the storyboard, so nothing is drawn or spent until it is approved. Pages of a story are numbered, and the header steps between them.

**What holds a character steady is the design sheet.** The page and keyframe models get the sheet as a reference image, and a carried sheet is the same file, so it costs nothing to reuse. A character without a sheet is redrawn from its description and will drift, and the panel says so. Characters with a sheet are also offered on the first screen ("From your scenes") for any new idea.

**The director is told the story so far.** The last page goes in full, panel by panel with its dialogue, because the next page picks up where it stops. Earlier pages are a line each, and the oldest are dropped first past 5,000 characters.

**Tested on two real pages.** A lighthouse keeper and a clockwork owl, both with design sheets, then page 2 with no direction given. The second storyboard continued the first (the boat hits the reef, she dives, she pulls the captain out) and arrived with both sheets ready. On the drawn pages the keeper's hair, goggles, coat and gloves and the owl's plating match. About 500 gems: two sheets and two pages. No film was rendered.

**Voices were being lost before they could be carried.** The faster model that writes scripts in this setup returned no voice for any character, so films had nothing to voice them from. A script that comes back with a voice missing now gets one from a second, small request. A voice is still only a description: it should keep a character recognisable from film to film, and it will not make two films sound identical.

**Not done.** A story's pages are separate scenes with separate films; there is no single film or export for a whole story yet. A character the director adds on a later page has no sheet until one is drawn. Sheets live on Mage's CDN for 30 days, after which a character has to be designed again.

## 2026-12-19, your Mage account

**Accounts, and the sign-in is Mage.** "No database, no accounts" kept sign-up off the path to a first film, and it still does: a guest works exactly as before. But a cast that outlives one browser and one month needs somewhere to live. Mage has no sign-in for other apps, so the Mage API key is the sign-in. "Connect Mage" checks the key with `GET /v1/account` and keeps it sealed (AES-256-GCM) in an HttpOnly cookie in that browser. Koma never writes the key down. The account's library is keyed by a hash of the key, so the same key opens the same library on any device.

**A connected account pays its own way.** Every Mage call in a request runs on the person's key, so generations draw from their gems, need no access code and skip the shared allowance. A job started on the demo key before connecting is still read on that key, if the access code allows. The director, the LLM that writes scripts and plans, still runs on the deployment's key.

**Characters live in the person's Mage account.** "Save to Mage" on a designed character creates a Mage character with the design sheet as its portrait (`POST /v1/characters`). Mage keeps character portraits for good, while results expire after 30 days, so a saved character can be cast long after its sheet has gone. Saving costs no gems (checked 2026-12-19) and Mage gives every character a unique handle (`mira-cg9m`), so the collisions that ruled this out on a shared account cannot happen on one's own. The picker on the first screen lists the account's characters, including ones made in the Mage app; those have no written look, so one is read from the portrait the first time they are cast. Koma keeps the full look and the voice beside the character, since Mage's notes stop at 500 characters.

**Pages are still drawn from the sheet as an image.** Every model Koma uses can take a character by `@handle` (`GET /v1/architectures`), and Cherry 2 and Magi 2 also send the character's voice clip with it. Neither is used yet. Passing the portrait's URL where the sheet's went changes nothing about how a page or a film is made, and has nothing to test. A voice clip per character is the next step: it is the only thing likely to keep a voice the same from film to film.

**Scenes sync through the store the allowance already uses.** Each project is saved whole, as the browser keeps it, in an Upstash Redis hash per account, or a file per account in local development. Every change stamps the project, and the newer copy wins, on the server and in the browser, so two devices cannot undo each other. Scenes made before connecting join the account. Changes are sent at most every two seconds per scene, since a render patches its project many times. Removing a scene leaves a dated marker in the account, so a second device drops its copy instead of sending it back, unless it changed the scene after the removal.

**Not done.** Pages and films are still Mage results and expire after 30 days; keeping them needs storage of our own (R2 or Vercel Blob). Rotating the Mage key opens an empty library: the scenes stay under the old key and the characters stay in the Mage account. Email sign-in would remove that, and the library is keyed by an id so it can be swapped in.

**Tested in Chrome on 2026-12-19.** Connect with a real key, the gems in the header, a scene saved from "another device" appearing in the list, Save to Mage on its character (`@kaede-zvt7`), that character offered on the first screen, removing the scene from the account, and disconnecting. Chrome offers to save the key as a password, because the field is a password field; that is left alone, since a password manager is a reasonable place for it. No gems were spent and the test characters were deleted.

## 2026-12-19, characters with details, long ideas and stories planned ahead

**A character is more than a look.** A character was a name, one free-text look and a voice, and nothing told the director who they were. Now every character can also have a role (who they are in the story and what they want), a personality (how they act and talk), an outfit kept apart from the body and face, and a height (short, average or tall). Only the name is needed. What the user writes is kept word for word and the director fills in the rest. Role and personality go to the script writer and the shot plan. Look, outfit and height are drawn. A page is out of date only when a drawn field changes.

**The details live in a dialog.** "Add a character" on the first screen was a picture and a name. It now opens a dialog with every field, a picture is optional, and the character comes back to the prompt as one chip that reopens the dialog. A character can be made from a description alone, with a design sheet drawn from it when the box is ticked. The voice can be set there too; before, it only appeared on the cast cards after the script was written.

**The outfit is separate so it can change.** An upload reads the look and the outfit from the picture, and anything typed wins over what was read, so a photo can be put in a described costume in one step. On a cast card, when only the outfit has changed since the sheet was drawn, the button reads "Redress" and the old sheet goes to the model as the reference with the instruction to keep the face.

**An idea can be long.** The limit was 600 characters and the box asked for "a sentence or two". It is now 6,000 characters, the box grows as it fills, and the director is told that a detailed idea is followed, not paraphrased. In a long idea Enter breaks the line and Cmd or Ctrl with Enter draws, so writing a story never buys a page by accident.

**A story can be planned as up to six pages.** The brief asks for one multi-panel page and one film, and that stays the default: the page count starts at 1. With more, the director first splits the telling into pages (following scene, chapter or page marks when the user wrote them), then each page is written from its own part with the whole plan and the pages before it in view. Each page writes the next, so they arrive in order. Every page is a scene like any other, with its own storyboard, edits and film.

**One cast for the whole story.** Page 1 lists everyone the story needs, including characters who first appear later, and the later pages are given that cast. A story drawn in one go gets a design sheet for every character before any page is drawn, and the price on the button includes them. A sheet designed on one page is used by every page of the story where that character has the same look and outfit.

**The story as a whole.** The pages of a story sit in a strip above the title with where each one stands. "Read the story" shows every drawn page down one column. "Watch the story" plays each page's film in order, starting the next when one ends. "Draw all storyboards" draws every page still waiting.

**A character added on the storyboard can be written in.** A new cast card was added to the cast list and to no panel. "Rewrite the story around this cast" writes the panels again around the cast as it stands. It is free, it replaces panel edits, and it is only offered before the first page is drawn.

**Checked.** 38 tests pass, including a three-page story run against a fake network: one plan, three scripts in order, three sheets, three pages drawn from the same sheets. The dialog, the storyboard, the strip and "Draw all" were clicked through in Chrome on mock results. The real director planned and wrote a three-scene story: it kept the scene breaks, the typed role and personality, a line of dialogue as written, and the same four looks on page 2. No gems were spent, so no real page or sheet has been drawn from the new fields yet.

**Not done.** The films of a story are played back to back, not joined into one file, and there is no export for a whole story. A character the director adds after page 1 has no sheet until one is drawn. Whether "Redress" keeps a face as well as a fresh upload does is untested on real models.

**The order a scene is made in is on the page.** After a page was drawn, its cast and storyboard sat in a closed section at the bottom, and nothing said they had been written first. A row of four steps under the title now reads Cast, Storyboard, Page, Film, each with where it stands. The first two open and scroll to their part, and that section starts open.

**The director suggests where the story goes.** Under a finished page, "Keep going" shows three ways on: the natural continuation, a complication, and a quieter moment. Picking one puts it in the box to edit, and "Other ideas" asks for three more. It is one small request to the script model when the page is first shown, costs no gems, and is skipped where a planned story already says what the next page holds.

**First real run of the new fields.** One page from a one-line idea, two characters each with a photo, a typed outfit, role, personality, height and voice, and a style read from a picture. Both faces carried from the photos, the typed outfits replaced the clothes in them, the shorter character was drawn shorter, and the roles showed in the dialogue. It cost 370 gems: 76 a sheet and 218 for the page, against 180 estimated for a page in a custom style.

**A note on the story is not an image edit.** Every note typed under a page went to the image model with the page and the words "change only what the instruction asks for, keep every other panel and the lettering". That is right for "make her jacket red" and cannot work for "do not show the budgies so early, build suspense": on a real page three such notes cost 180 gems each and came back with the birds painted out of one panel and the last bubble still saying "They're real!". Now the director reads a whole-page note first. A note about how something looks is painted in as before. A note about what happens, when, or what is said gets the storyboard rewritten, with the cast kept, and the page drawn fresh from it with the design sheets and the style picture. A note on a selected panel is always painted. Tried on the director with five real notes: both story notes were rewritten with nothing left that reacted to the missing birds, and three drawing notes were passed through in about a second each. No page has been drawn through the new route on real models yet.

**An editor's note on the storyboard.** A storyboard could only be changed one panel field at a time. Under it there is now a box for a note on the whole page ("no kangaroo, keep it a mystery until the last panel"). The director rewrites every panel to follow it and keeps the cast. It costs nothing because nothing is drawn, and the storyboard from before is kept so the last rewrite can be undone. Tried on a real page 2: a story note moved the reveal to the last panel, and "make it night time with stars" rewrote the setting and every description.

**A page can be removed from where it is.** Removing a scene was only on the first screen. Each page now has "Remove this page" under its tools. In a story the later pages move up one, and a planned story drops that page from its plan so it is not written again.

**A story is animated in one go.** Films were started one page at a time. The story strip now has "Animate the story" and "Draft the story": every drawn page without a film is animated with the film options of the open page, and a final run also takes pages that only have a draft. The button shows the total and asks before spending it, since three final films are about 40,000 gems. Each page still gets its own film, because one generation is 15 seconds; "Watch the story" plays them in order. Two pages are worked on at a time to stay inside Mage's limit of 20 jobs in flight. Pages not yet started are forgotten if the tab is reloaded mid-run; the ones under way resume. Tested against a fake network only.

**Decisions are asked in the app, not in a browser alert.** Removing a scene or a page, loading a page's storyboard and animating a whole story each used the browser's confirm box. They now use one dialog of the app's own. For a story it lists every page with its length and price, the total, the film settings and the time, and Cancel holds the focus so a stray Enter never spends gems. Three pages of a story are animated at once instead of two, so a three-page story takes about as long as one page.

**The stop before rendering is a choice.** After the keyframes are painted, the director compares them with the script and with each other and lists what it doubts. Any doubt used to stop the film on the still preview, so that a 76-gem frame could be fixed before a 12,800-gem render. On a real three-page story it flagged two or three shots on every page, so "Animate the story" stopped three times and rendered nothing. The flags were small: a prop missing between two shots, a background that drifted. The stop is now a film setting, "If the director flags a shot", and it is off unless turned on: asking for a film makes a film, and the flags are kept with the shots to read afterwards. "Review shots first" still stops on purpose. Films already waiting on a review can be sent to render together from the story strip.

**The story has a panel of its own.** Story actions sat in a row of small buttons above one page's title and read as part of that page. They are now in a bordered panel headed "The whole story": the cover and the pages side by side with where each stands, then three labelled rows, Open (read, watch), Make (draw all storyboards, animate or draft the story, render waiting films, the cover) and Download. Under it a line says "This page · Page 1 of 3", and everything below is about that page.

**The manga downloads as one PDF with a generated cover.** "Make a cover" asks for a title, or lets the director name the manga, and draws one illustration with the title lettered on it, from the cast's design sheets and the story's style. It is kept on the story's first page and opens the reader. "Manga · PDF" puts the cover and every drawn page into one file. The PDF is written in the app: a JPEG goes into a PDF untouched, so the pages keep their full quality and no library is needed. "Films · zip" packs every page's film in page order. Tried on a real three-page story: the cover cost about what a page does, the title was lettered correctly, and the PDF opened in macOS with four pages. The director was told not to give away the ending and put the flock of budgies on the cover anyway. The films are still separate files.

**A voice can be heard before a film is made, and the film uses what was heard.** A voice was only a description, and the first time anyone heard it was in a 12,800-gem film. Beside each voice there is now "Sample": Seed Audio 1.5 speaks one of the character's own lines for five seconds, for 19 gems. To change the voice, edit the description and sample again; "Another" gives a different take of the same description. A finished sample is saved on Mage as an audio reference, and the film prompt mentions it ("Mika speaks in the voice of @handle"), so the film is voiced from that clip, up to three characters a film. Samples are kept by character name and description, not by scene, so every page of a story uses the same clip.

**Does the film really use the clip?** One 4-second 480p test (420 gems) with a saved voice was accepted and spoke its line. By pitch alone the test clip sat near the sample (median 348 Hz against 314 Hz), while the same character in an earlier film without a saved voice measured 271 Hz in one shot and 198 Hz in another, which is a voice changing inside one film. Pitch is a crude measure and nobody has compared them by ear yet.

**The whole film is one file.** "Whole film · MP4" in the story panel joins every page's film in order into a single video with sound. It is done in the browser with WebCodecs through Mediabunny: each film is decoded and encoded again into one H.264 file, with every frame's time moved along by the films before it. The film models write sound at 32 kHz, which Chrome will not encode as AAC, so the sound is brought to 48 kHz stereo on the way through. Tried on a real three-page story: 15 + 20 + 15 seconds came out as one 50.2-second 1080p file of 46 MB with all eleven spoken lines in order. It took about six minutes in a window that was in the background, so it is slower than the film is long.

**The story player is one player with every film in view.** "Watch the story" made a new player for each film and relied on it starting itself, and showed only "Page 1 of 3" and two small arrows to say there was more. A report said it only showed the first page; that could not be reproduced, on test films or on the real ones. It is now a single player told to play the next film when one ends, with a button to start it if the browser will not, and a strip under it of every film in the story with the one playing marked.

## 2026-12-19, edits move to Nano Banana

**The first edit test was unfair to Nano Banana.** It sent GPT Image 2.6's page, which is 1664x2432, with `aspect_ratio: "2:3"`. Nano Banana only takes fixed ratios, so it had to build a 1664x2496 canvas and recompose the whole page, which is the "re-rendered with harsher contrast" result. GPT Image 2.6 returns 1664x2432 for "2:3", so its input and output matched by chance. The GPT result in that comparison was also overwritten an hour later by a different edit (the lantern in panel 3).

**Retest.** Three edits chained on the same page, each starting from the previous result: a grin and a new line in panel 2, a red lantern in panel 3, and a deep blue scarf in panel 5. GPT Image 2.6 got its page as drawn. Nano Banana 3 got the same page padded with white to exact 2:3, once at minimal thinking and once at high. Untouched panels were compared with the original by SSIM. Outputs, numbers and the script are in `bakeoff/out/edit-retest`. 996 gems.

| Untouched panels | After edit 1 | After edit 2 | After edit 3 |
| --- | --- | --- | --- |
| GPT Image 2.6 | SSIM 0.55 to 0.58, brightness +2 to +3 | 0.44 to 0.50, +4 to +6 | 0.37 to 0.41, +8 to +10 |
| Nano Banana 3, minimal | 0.99, no change | 0.99 | 0.99, -0.5 |
| Nano Banana 3, high | 0.99 | 0.99 | 0.99, -0.4 |

All three made the grin, the line and the lantern. GPT Image 2.6 made the scarf clearly blue; both Nano runs made it a muted purple-blue. Nano at minimal took about 30 seconds against 43 to 59, and costs 76 gems against 180.

**Decision: edits use Nano Banana 3 at minimal thinking, on an exact 2:3 canvas.** The drift the first test worried about is real, but it is GPT Image 2.6's: it redraws every panel on every edit and lightens the page, so a page edited three times no longer looks like the one approved. Before an edit the server pads a page that is not exactly 2:3 with white paper (`lib/edit.ts`). Nano's output is exactly 2:3, so later edits go through untouched. The page stays a GPT Image 2.6 drawing. High thinking did no better, so it is not used. An edit now costs 76 gems.

**Checked in the app.** One edit through `/api/page` on the original page: padded on the server, returned at 1664x2496 for 76 gems, the line and grin changed, and the three untouched panels at SSIM 0.994 to 0.995.

**Not proven.** One page, one run per setting. Colour changes on a mostly black-and-white page were Nano's weakest result, so a note asking for a colour may need saying twice.

## 2026-12-19, films move to Muse Video 2

**Why look again.** Cherry 2 Pro was chosen against Seedance 2.5, Magi 2 and Cherry 2 in one multi-shot bake-off. The models that lead the public boards were never run that way. On 16 December Arena (formerly LMArena) had Meta's Muse Video 2 first for image-to-video (1,580, 72 ahead of Gemini Omni 1.2 Flash) and text-to-video. Artificial Analysis had HappyWan, PixVerse V7 and Muse Video 2 level at the top of image-to-video with audio, and Muse Video 2 first for text-to-video. Gemini Omni is not on Mage. HappyWan and PixVerse had only been tried as one shot from a first frame, the setup that loses audio across cuts, though they also take reference images.

**The 720p screen.** The same five keyframes and the same shot-plan prompt as the Cherry 2 Pro 720p film, rendered by four more models in reference mode: 15 seconds, 16:9, with sound. 11,343 gems. Outputs, contact sheets, transcripts and the script are in `bakeoff/out/film-screen`.

| Model | Gems | Render | Lines heard | Motion | Seen in the frames |
| --- | --- | --- | --- | --- | --- |
| Cherry 2 Pro (existing) | 5,198 | 233s | 4 of 4 | 10.4 | Follows the plan, shot 1 mostly a camera push, the last shot holds about 3 seconds |
| Muse Video 2 | 1,800 | 107s | 4 of 4 | 23.7 | The most action: the spirit lunges, the jump from several angles, added in-betweens. Her sneakers became striped socks in one close-up |
| PixVerse V7 | 1,600 | 214s | 4 of 4 | 16.7 | Closest to the plan with more energy than Cherry |
| HappyWan | 2,250 | 491s | 4 of 4, plus "Yes!" | 5.4 | Faithful and calm, long holds |
| Seedance 2.6 | 5,693 | 319s | 4 of 4, plus ad-libs | 6.8 | Close to Cherry in look and pacing |

Motion is the median change between frames, eight a second; it cannot tell animation from jitter. Lines were checked on a Parakeet transcript.

**Decision: Muse Video 2 at 720p is the default film model.** AJ watched the films side by side and chose it. It costs 120 gems a second, about a seventh of Cherry 2 Pro at 1080p, and came back in under two minutes. Cherry 2 Pro, Seedance 2.5, Magi 2 and Cherry 2 stay in the picker, and films already made keep their settings.

**Drafts.** A Cherry 2 480p draft costs about what a Muse final does, so a draft is now offered only when it is under half the final's render price: for Cherry 2 Pro and Seedance finals, not for Muse. Wait times in the interface now come from each model's measured render time.

**Checked in the app.** One single-shot film through `/api/video` on Muse Video 2: 4 seconds at 1280x720 with sound, the planned line spoken word for word, 480 gems.

**Not proven.** One scene, an action chase, which favours a model that moves a lot. A quiet dialogue scene, acting and lip sync have not been compared. Muse renders 720p only. Its content filter is Meta's and is strict; a refused film is refunded.

## 2026-12-19, bring your own Mage key

**Prod said "View only" and offered no way out.** Guests can only spend the deployment's gems when there is a shared allowance, and the allowance needs a shared store (Upstash Redis), which production never had. The Connect Mage button was also hidden whenever that store was missing, because it was tied to scene sync. So nobody could create on production.

**Decision: a deployment without a shared allowance is bring-your-own-key.** Guests browse the gallery, examples and shared films for free. Creating asks them to connect their Mage API key, in the header, on the main button and from any generate request, and every generation is paid from their own gems. No gem cap, store or access code is needed for that. Connecting no longer depends on scene sync: without a store, scenes stay in the browser and the dialog says so, and characters saved to Mage still carry across devices. The demo allowance with an access code still works where a store is configured.

**Checked** on a local production build with Vercel's settings and no store: a guest sees "Connect Mage to create" and the dialog; after connecting with a real key, generate requests pass the gate and the character list loads.

**Checked on production, 19 December.** With a connected key: the key was accepted and the balance shown, the director wrote a five-panel script in 14 seconds, and GPT Image 2.6 drew the page at 1664x2432 for 161 gems. Five keyframes followed for 76 gems each in 78 seconds, the shot plan in 30 seconds, and Muse Video 2 rendered a 15-second 1280x720 film with sound for 1,800 gems in 115 seconds: five shots in page order, 2,341 gems in all, matching the estimate above. The lines were not transcribed on this run.

## 2026-12-19, open source

**Decision: the repository is public under the MIT License.** The reasons in this log are easier to check with the code, the prompts and the bake-off script beside them: https://github.com/aj47/mage-manga-anime. Before publishing, every commit was scanned for secrets and none were found; keys, the access code and the session secret live only in environment settings. The files in `docs/mage/` are copies of Mage's public API documentation and stay Mage's. The gallery pages and films in `public/` were generated with the Mage API.
