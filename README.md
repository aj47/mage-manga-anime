# Koma

Write one line. Koma draws it as a manga page, lets you refine the page, then animates that page into a short anime film with voices and sound. Both can be previewed and downloaded.

Built on the [Mage API](https://docs.mage.space/api/overview) for the Mage technical assignment. Product and technical decisions, with reasons, are in [DECISIONS.md](DECISIONS.md).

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
              optional: review shots, redo a keyframe, edit the plan
                               │
                               ▼
        Cherry 2 Pro, keyframes as references ──► one anime film with voices and sound
                               │
                               ▼
        check: transcript against the lines, frame strips against a list of AI mistakes
```

Every Mage generation is asynchronous. The server submits and returns a request id; the browser polls a status route until the result is ready, so no serverless function waits on a video.

| Path | What it does |
| --- | --- |
| `app/api/script` | Idea → script, through the director |
| `app/api/cast` | Starts a character design sheet, from a description or an uploaded picture |
| `app/api/page` | Starts a page, or an edit of the current page |
| `app/api/keyframes` | Starts one anime keyframe per panel |
| `app/api/plan` | Writes the shot plan from the page and the keyframes |
| `app/api/video` | Renders the plan into a prompt and starts one or two takes of the film |
| `app/api/check` | Checks a finished take for dropped lines and visible mistakes |
| `app/api/account` | Gem balance |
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

To work on the interface without spending gems, set `MAGE_MOCK=1`. The director still runs; pages and films are canned.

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

Vercel, with the variables from `.env.example` set on the project. Nothing else is needed: there is no database, and results stay on Mage's CDN.
