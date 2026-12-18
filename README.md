# Koma

Write one line. Koma draws it as a manga page, lets you refine the page, then animates that page into a short anime film with voices and sound. Both can be previewed and downloaded.

Built on the [Mage API](https://docs.mage.space/api/overview) for the Mage technical assignment. Product and technical decisions, with reasons, are in [DECISIONS.md](DECISIONS.md).

## Try it in 30 seconds

Open the home page and choose any of the five saved scenes. Tap a panel or scrub the player. The other side follows. Use **Remix this scene** to copy the idea and art style. Watching the examples never starts a job.

To direct a scene, choose **Storyboard first**. After drawing the page, select a panel and describe an edit. **Review shots first** opens a timed preview of painted stills. Correct the staging of a single frame, then decide whether to render the whole film. Once a take is ready, **Edit panels** switches the page from playback to editing. **Keep** marks a favorite in this browser. Download both files while the results are available.

## How it works

```
idea ──► director (LLM) ──► script: cast, 4 to 6 panels, dialogue, movement
                               │
              optional: storyboard review, cast design sheets, reference uploads
                               │
                               ▼
        GPT Image 2.6 ──► manga page (one image)
                               │        ▲
                               │        └── refine: the page goes back in with an instruction,
                               │            optionally aimed at one clicked panel
                               ▼
        Nano Banana 3 ──► one anime keyframe per panel (clean cel frames, no lettering)
                               │
        director reads the page and keyframes ──► shot plan: camera, action, what moves, lines
                               │
              review on request or if direction is uncertain, correct an individual frame
                               │
                               ▼
        Cherry 2 Pro, keyframes as references ──► one anime film with voices and sound
                               │
                               ▼
        match observed cuts, sample each shot and check English dialogue when enabled
```

Every Mage generation is asynchronous. The server submits and returns a request id; the browser polls a status route until the result is ready, so no serverless function waits on a video.

| Path | What it does |
| --- | --- |
| `app/api/script` | Idea → script, through the director |
| `app/api/cast` | Starts a character design sheet, from a description or an uploaded picture |
| `app/api/page` | Starts a page, or an edit of the current page |
| `app/api/reconcile` | Reads back the edited page and identifies affected panels |
| `app/api/keyframes` | Starts one anime keyframe by panel index |
| `app/api/plan` | Writes the shot plan from the page and the keyframes |
| `app/api/video` | Renders the plan into a prompt and starts one take per request |
| `app/api/check` | Checks a finished take for dropped lines and visible mistakes |
| `app/api/account` | Remaining shared demo allowance after access |
| `app/api/jobs/[id]` | Status of a Mage request |
| `app/api/download` | Streams a Mage result with a filename |
| `app/s` | Public showcase page for share links and gallery examples |
| `lib/mage.ts` | Mage client: submit, status, error wording, mock mode |
| `lib/director.ts` | The LLM calls and their prompts |
| `lib/prompts.ts` | Page, edit, design sheet, keyframe and film prompts |
| `lib/models.ts`, `lib/film.ts` | Model presets and the film options |
| `lib/client/` | Browser store (localStorage), polling, generation actions, panel detection, share links |
| `components/` | Prompt screen, manga page, cast and storyboard editors, film screen |
| `bakeoff/` | Script that runs candidate models on one fixed story and builds a comparison page |

## Run it

```bash
pnpm install
cp .env.example .env.local   # fill in the keys
pnpm dev
```

For a fully local session run `MAGE_MOCK=1 pnpm dev`. No keys are required. The mock uses the Storm example for all prompts, with fixed art and film. It exercises the job flow and cannot demonstrate a requested change or a new model's quality. Mock links open the saved example.

For real generation configure the Mage key and an OpenAI-compatible vision director in `.env.local`. A transcription model is optional. Enable `DIRECTOR_TIMESTAMPS=1` only for models supporting segment timestamps via `verbose_json`. Text-only comparisons are marked partial. Visual checks sample four images per shot. Neither check verifies voice identity or lip sync.

## Verify locally

```bash
pnpm lint
pnpm exec tsc --noEmit
pnpm test         # workflow, recovery, plan, checks and spending with mocked network
pnpm test:cuts    # needs ffmpeg, uses three bundled films and RGB reference thumbnails
pnpm build
pnpm test:smoke   # starts and stops a separate loopback server in mock mode
```

The smoke test checks guest access, the production HTTP flow and media bytes. Run a separate browser pass for native playback, scrubbing, mobile layout, downloads and reloads. The bake-off below uses real generation when configured.

## Bake-off

```bash
pnpm bakeoff balance
pnpm bakeoff pages                              # one page per image model
pnpm bakeoff edit page-gpt-image-2.6 "make panel 3 a close-up on her eyes"
pnpm bakeoff keyframes page-gpt-image-2.6       # each panel as an anime frame
pnpm bakeoff multi cherry-2-pro magi-2 --seconds 15          # one multi-shot film per model
pnpm bakeoff shots 3 happywan pixverse-7 lemon-2 --seconds 5 # one shot per model, from its keyframe
open bakeoff/out/index.html
```

Each run logs gems charged and seconds taken per model.

## Deploy

Public examples and shared results can be viewed without a code. For paid generation on Vercel, set `ACCESS_CODE`, a positive `DEMO_GEM_LIMIT` (default 30,000), and `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Missing settings leave the deployment view-only. Leave mock mode off for paid runs. Protect other public hosts with equivalent configuration. Keep all keys and codes server-side in environment settings.

The shared ledger stores operation IDs and server estimates under a hashed `DEMO_BUDGET_ID`. Each new job reserves its estimate atomically before submission. Replays with the same operation ID use the original reservation. Failed and uncertain jobs retain their reservation. Changing the budget ID creates a new allowance. This limits estimated Mage spend. It cannot cap actual charges if model prices change or cover external director costs.

Local development with a positive limit and no Redis uses a single-process file in the project root. Set the limit to 0 or leave it unset for unlimited local use. A browser stores projects, receipts and outcomes locally. No uploaded photo is persisted in the project. A lost upload before acknowledgement may require reattaching it. Share links carry the original idea and media URLs in the fragment. They expire 30 days after the source page was created.
