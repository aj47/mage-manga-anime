# Koma

Write one line. Koma draws it as a manga page, lets you refine the page, then animates that page into a short anime film with voices and sound. Both can be previewed and downloaded.

Built on the [Mage API](https://docs.mage.space/api/overview) for the Mage technical assignment. Product and technical decisions, with reasons, are in [DECISIONS.md](DECISIONS.md).

## How it works

```
idea ──► director (LLM) ──► script: characters, 4 to 6 panels, dialogue, motion
                               │
                               ▼
              Mage image model ──► manga page (one image)
                               │        ▲
                               │        └── refine: the page goes back in with an instruction
                               ▼
     colour key: the page colourised, lettering removed (the video model copies its reference)
                               │
                               ▼
     director reads the lettered page ──► shot list with timings and spoken lines
                               │
                               ▼
     Mage video model, page as reference ──► one anime clip with sound
```

Every Mage generation is asynchronous. The server submits and returns a request id; the browser polls a status route until the result is ready, so no serverless function waits on a video.

| Path | What it does |
| --- | --- |
| `app/api/script` | Idea → script, through the director |
| `app/api/page` | Starts a page, or an edit of the current page |
| `app/api/colour` | Starts the colour key: the page colourised and stripped of lettering |
| `app/api/video` | Writes the shot list from the page, then starts the clip from the colour key |
| `app/api/jobs/[id]` | Status of a Mage request |
| `app/api/download` | Streams a Mage result with a filename |
| `lib/mage.ts` | Mage client: submit, status, error wording, mock mode |
| `lib/director.ts` | The two LLM calls and their prompts |
| `lib/prompts.ts` | Page, edit and film prompts |
| `lib/models.ts` | Model presets, chosen by env |
| `lib/client/` | Browser store (localStorage), polling, and the generation actions |
| `components/` | Prompt screen, manga page, film screen |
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
pnpm bakeoff pages                         # one page per image model
pnpm bakeoff edit page-nano-banana-3 "make panel 3 a close-up on her eyes"
pnpm bakeoff film page-nano-banana-3 cherry-2 seedance-2.5 --seconds 10 --res 480p
pnpm bakeoff panels && pnpm bakeoff shots  # the per-panel alternative
open bakeoff/out/index.html
```

Each run logs gems charged and seconds taken per model. `--max-gems` stops a run before it overspends.

## Deploy

Vercel, with the variables from `.env.example` set on the project. Nothing else is needed: there is no database, and results stay on Mage's CDN.
