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

**Open: page as one image vs directed panels.** Both get generated from the same story and compared before the UI is committed to one.
- Single image: one call, coherent style, edits are whole-image instructions.
- Directed panels: each panel is its own image with shared character references, laid out in code. Per-panel refine, clean first frames for video.

**Blocked: the Mage key returns 402 `payment_required`.** The API needs a paid gem pack or plan on the account; signup or gifted bonus gems do not lift the gate. Until that clears, the app is built against a mock Mage client with the same request shapes.
