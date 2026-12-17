# Decisions

Running log of product and technical decisions for the Mage manga-to-anime assignment. Newest at the bottom.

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

**Open: models.** Defaults are Nano Banana 3 at 2K for the page and Cherry 2 at 720p for the film, from Mage's own guidance. The bake-off decides.

**Blocked: the Mage key returns 402 `payment_required`.** The API needs a paid gem pack or plan on the account; signup or gifted bonus gems do not lift the gate. Until that clears, the app is built against a mock Mage client with the same request shapes.
