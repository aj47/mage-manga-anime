# Decisions

Running log of product and technical decisions for the Mage manga-to-anime assignment. Newest at the bottom. Open questions are listed first and move into the log once answered.

## Open questions

- **Which video pipeline gives studio-anime motion?** Being tested: one multi-shot generation from per-shot keyframes (Cherry 2 Pro, Seedance 2.5) against one clip per shot from a first frame (Plum, Lemon 2, Melon Pro, Wan 3, HappyWan, PixVerse 7, MiniMax-H3), stitched.
- **If per-shot clips win, where are they stitched?** In the browser (WebCodecs), or in a server function with ffmpeg and blob storage.
- **Where do shared projects live?** Share links and a gallery need storage outside the browser; localStorage cannot serve a link.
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
