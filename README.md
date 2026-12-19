# Koma

コマ (koma) is the Japanese word for both a manga panel and a frame of animation.

Write one line. Koma draws it as a manga page, lets you refine the page, then animates that page into a short anime film with voices and sound. Both can be previewed and downloaded.

Built on the [Mage API](https://docs.mage.space/api/overview) for the Mage technical assignment. Product and technical decisions, with reasons, are in [DECISIONS.md](DECISIONS.md), and illustrated with bake-off outputs, test films and screenshots at [/decisions](https://koma-taupe-ten.vercel.app/decisions).

## Try it in 30 seconds

Press play on the featured scene or choose one of the five films under **Made with Koma**. The manga page and film open together. Tap a panel or scrub the player. The other side follows. **See how it was made** opens the scene as a full project: its storyboard, keyframes, shot plan, film and the result of the automatic check. Open the shot plan, or press **Fix shot** on a flag, to see the review screen. Nothing in an example starts a job. **Remix this scene** brings the idea and style into the composer. **My scenes** opens your library. The **Motion** switch controls the backdrop and silent hover previews for this tab. It follows your system’s reduced motion setting until you change it.

Write one line or a whole story, up to 6,000 characters. **Add a character** opens a dialog where a role, personality, look, outfit, height, voice and picture can each be filled in or left to the director. Raise **Pages** to tell the idea over up to six pages: the story is planned first, every page is written from its own part, and the pages can be read or watched in order from the strip above the title. Pick one of four looks, or choose **Your own** and upload any picture drawn the way you want: its style is read off it and used for the page and the film. To direct a scene, choose **Storyboard first**. After drawing the page, select a panel and describe an edit. **Draft first** renders the film on Cherry 2 at 480p for about an eighth of the final price, so the staging, the cuts and the dialogue can be checked before **Render the final**. **Review shots first** opens a timed preview of painted stills. Correct the staging of a single frame, give a long line more time, then decide whether to render. While a film renders, the same stills play with their lines as captions. Once a take is ready, a flag from the check opens the shot it names. **Edit panels** switches the page from playback to editing. **Keep** marks a favorite in this browser. Films play with their sound. **Subtitles** shows the spoken lines on any film, and **Download with subtitles** saves a copy with them drawn into the picture, made in the browser. **Keep going** under a finished page writes the next page of the story, or a new story, with the same cast: looks, voices, design sheets and style carry over, and characters with a design sheet can be cast again from the first screen. **Export** under the film gives every piece as its own file: each panel cut from the page, each anime frame, each shot as a clip with its sound, the subtitles as .srt, or all of it in one zip with the story as JSON. Download while the results are available. **Connect Mage** signs in with a Mage API key: scenes and stories are kept in the account and open on any device, **Save to Mage** on a designed character puts it in your Mage account for good, and generations use your own gems.

## Why this is not Story Studio

Mage already has two tools that turn a prompt into a film. [Story Studio](https://www.mage.space/help/tools/story-studio) writes 5 to 20 scene scripts and generates each scene as its own clip. [Sidekick](https://docs.mage.space/features/sidekick) is an agent that plans, generates, edits and checks a production by conversation. Koma is narrower, and built around the page:

- **The manga page is the source and the player.** The film is made from a page you can read and edit, and a panel is a control: tap it and the film jumps to its shot.
- **One generation, not a clip per scene.** Every shot renders in a single multi-shot take, so voices, score and character designs carry across cuts and nothing is stitched.
- **The expensive step is last and previewed.** The plan is a timed set of stills with the lines on them, free to play and edit, before a final on Muse Video 2 at about 1,800 gems, or a draft and a 1080p final on Cherry 2 Pro at about 12,800.
- **The check is against the script.** A finished take is transcribed and compared line by line with what the plan asked for, and sampled frames are reviewed per shot, with a way back to the shot that failed.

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
              every spoken line is given the time it takes to say
              review on request or if direction is uncertain, correct an individual frame
                               │
              optional, before a Cherry 2 Pro final: Cherry 2 at 480p ──► a draft
                               ▼
        Muse Video 2, keyframes as references ──► one anime film with voices and sound
                               │
                               ▼
        match observed cuts, sample each shot and check English dialogue when enabled
                               │
                               └── a flag opens the shot it names for a fix and a retake
```

Every Mage generation is asynchronous. The server submits and returns a request id; the browser polls a status route until the result is ready, so no serverless function waits on a video.

| Path | What it does |
| --- | --- |
| `app/api/script` | Idea → script, through the director |
| `app/api/outline` | Plans a story as pages: what happens on each |
| `app/api/revise` | Reads a note on a page: repaint it, or rewrite the storyboard |
| `app/api/next` | Suggests three ways the next page could go |
| `app/api/cover` | Names the manga and draws its cover |
| `app/api/voice` | Makes a five-second voice sample, and saves it for films |
| `app/api/cast` | Starts a character design sheet, from a description or an uploaded picture |
| `app/api/page` | Starts a page, or an edit of the current page |
| `app/api/reconcile` | Reads back the edited page and identifies affected panels |
| `app/api/keyframes` | Starts one anime keyframe by panel index |
| `app/api/plan` | Writes the shot plan from the page and the keyframes |
| `app/api/video` | Renders the plan into a prompt and starts one take per request |
| `app/api/check` | Checks a finished take for dropped lines and visible mistakes |
| `app/api/account` | Remaining shared demo allowance after access |
| `app/api/me` | Connects a Mage account by its API key, sealed in a cookie; reports its gems |
| `app/api/library` | The connected account's scenes, for the browser to merge with its own |
| `app/api/characters` | Characters in the connected Mage account: list, save from a design sheet, remove |
| `app/api/jobs/[id]` | Status of a Mage request |
| `app/api/download` | Streams a Mage result with a filename |
| `app/s` | Public showcase page for share links and gallery examples |
| `lib/mage.ts` | Mage client: submit, status, error wording, mock mode |
| `lib/director.ts` | The LLM calls and their prompts |
| `lib/prompts.ts` | Page, edit, design sheet, keyframe and film prompts |
| `lib/models.ts`, `lib/film.ts` | Model presets, the film options, the draft tier and line timing |
| `lib/examples.ts`, `lib/examples/` | What produced each gallery film, so an example opens as a project |
| `lib/session.ts`, `lib/library.ts` | The sealed Mage key, and each account's saved scenes and character notes |
| `lib/client/` | Browser store (localStorage), account sync, polling, generation actions, panel detection, share links |
| `components/` | Prompt screen, manga page, cast and storyboard editors, film screen |
| `bakeoff/` | Script that runs candidate models on one fixed story and builds a comparison page |

## Run it

```bash
pnpm install
cp .env.example .env.local   # fill in the keys
pnpm dev
```

For a fully local session run `MAGE_MOCK=1 pnpm dev`. No keys are required. The mock uses the Storm example for all prompts, with fixed art and film. It exercises the job flow and cannot demonstrate a requested change or a new model's quality. Mock links open the saved example.

For real generation configure the Mage key and an OpenAI-compatible vision director in `.env.local`. A transcription model is optional: without `DIRECTOR_TRANSCRIBE_MODEL` the dialogue half of the check reports unavailable. Enable `DIRECTOR_TIMESTAMPS=1` only for models supporting segment timestamps via `verbose_json`. Text-only comparisons are marked partial. Visual checks sample four images per shot. Neither check verifies voice identity or lip sync.

## Verify locally

```bash
pnpm lint
pnpm exec tsc --noEmit
pnpm test         # workflow, recovery, plan, checks, drafts, examples and spending with mocked network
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

By default a deployment is bring-your-own-key: anyone can browse the examples and shared results, and creating asks them to **Connect Mage** with their own API key, so every generation is paid from their gems. This needs only `MAGE_API_KEY` (for the director's support calls), the director settings and `SESSION_SECRET`. Public examples and shared results can be viewed without a code. For paid generation on Vercel, set `ACCESS_CODE`, a positive `DEMO_GEM_LIMIT` (default 30,000), and `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Without them, guests create only after connecting their own key. Leave mock mode off for paid runs. Protect other public hosts with equivalent configuration. Keep all keys and codes server-side in environment settings.

Anyone can instead connect their own Mage account with **Connect Mage**. Set `SESSION_SECRET` (any long random string) on Vercel for this. Connected accounts generate on their own gems with no code, save characters to their Mage account, and keep their scenes in the same Upstash Redis. Local development keeps a generated secret in `.koma-session-secret` and each account's scenes in `.koma-library/`.

The shared ledger stores operation IDs and server estimates under a hashed `DEMO_BUDGET_ID`. Each new job reserves its estimate atomically before submission. Replays with the same operation ID use the original reservation. Failed and uncertain jobs retain their reservation. Changing the budget ID creates a new allowance. This limits estimated Mage spend. It cannot cap actual charges if model prices change or cover external director costs.

Local development with a positive limit and no Redis uses a single-process file in the project root. Set the limit to 0 or leave it unset for unlimited local use. A browser stores projects, receipts and outcomes locally. No uploaded photo is persisted in the project. A lost upload before acknowledgement may require reattaching it. Share links carry the original idea and media URLs in the fragment. They expire 30 days after the source page was created.

## License

The code is released under the [MIT License](LICENSE). The files in `docs/mage/` are copies of Mage's public API documentation and belong to Mage. The gallery pages and films in `public/` were generated with the Mage API.
