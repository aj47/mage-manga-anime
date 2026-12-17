---
agent:
  instructions: Use this search API to find relevant content across this site with keywords or natural-language queries, instead of crawling individual pages. Results are returned in Markdown.
  endpoint: https://docs.mage.space/.well-known/search?q={query}
  method: GET
  documentation: https://developers.cloudflare.com/ai-search/how-to/search-for-agents/
---

> ## Documentation Index
> Fetch the complete documentation index at: https://docs.mage.space/llms.txt
> Use this file to discover all available pages before exploring further.

# Video models compared: every Mage video model

> Every video model on Mage side by side: Characters, reference limits, audio references, Character Voices, frame controls, video references, and the longest unlimited clip on each plan.

Video models differ on things that matter more than a quality ranking: whether a Character can be carried into the clip, how many references they take, whether they take a voice, and whether you can pin the first and last frame. This page comes straight from the model definitions.

## Feature support

| Model | Characters and References | Max reference images | Audio references | Character Voices | First frame | Last frame | Video references |
| - | - | - | - | - | - | - | - |
| Cherry Mini | Yes | 8 | 3 | Yes | Yes | Yes | Yes |
| Cherry | Yes | 8 | 3 | Yes | Yes | Yes | Yes |
| Cherry Pro | Yes | 8 | 3 | Yes | Yes | Yes | Yes |
| Cherry 2 | Yes | 10 | 3 | Yes | Yes | Yes | Yes |
| Cherry 2 Pro | Yes | 29 | 3 | Yes | Yes | Yes | Yes |
| Seedance 2.0 Mini | Yes | 8 | 3 | Yes | Yes | Yes | Yes |
| Seedance 2.0 Fast | Yes | 8 | 3 | Yes | Yes | Yes | Yes |
| Seedance 2.0 | Yes | 8 | 3 | Yes | Yes | Yes | Yes |
| Seedance 2.5 Flash | Yes | 10 | 3 | Yes | Yes | Yes | Yes |
| Seedance 2.5 | Yes | 29 | 3 | Yes | Yes | Yes | Yes |
| Grok Video | Yes | 5 | No | No | No | No | Yes (source) |
| Lemon | Yes | 10 | 5 | Yes | Yes | Yes | Yes |
| Lemon 2 | Yes | 50 | 10 | Yes | Yes | Yes | Yes |
| Wan 3.0 | Yes | 10 | 5 | Yes | Yes | Yes | Yes |
| HappyWan | Yes | 50 | 10 | Yes | Yes | Yes | Yes |
| Muse Video 2.0 | Yes | 20 | 5 | Yes | No | No | Yes |
| PixVerse 7.0 | Yes | 30 | 5 | Yes | Yes | No | Yes |
| Magi 2.0 | Yes | 10 | 5 | Yes | No | No | Yes |
| LTX Video Distilled | No | 1 | No | No | Yes | No | No |
| LTX Video Dev | No | 1 | No | No | Yes | No | No |
| Melon | Yes | 7 | No | No | Yes | Yes | No |
| Melon Pro | Yes | 7 | No | No | Yes | Yes | No |
| MiniMax-H3 Turbo | Yes | 9 | 3 | Yes | Yes | Yes | Yes |
| Pika H3 Flex | Yes | 9 | 3 | Yes | Yes | Yes | Yes |
| MiniMax-H3 | Yes | 9 | 3 | Yes | Yes | Yes | Yes |
| Plum | Yes | 9 | 3 | Yes | Yes | Yes | Yes |
| Plum Max | Yes | 9 | 3 | Yes | Yes | Yes | Yes |
| Plum Fast | Yes | 9 | 3 | Yes | Yes | Yes | Yes |
| Wan Video v2.2 | No | 1 | No | No | Yes | No | No |
| Wan Video v2.2 Lightning | No | 1 | No | No | Yes | No | No |

On Lemon, Lemon 2, Melon, MiniMax-H3, Plum, Wan 3.0, HappyWan, and PixVerse 7.0, frame mode and reference mode are separate: a generation uses a first or last frame, or Characters and References, not both. Pear takes a Character as the motion target and is covered under [Motion Control](https://docs.mage.space/models/pear-motion-control.md). To recast a video you already have, use [Magejutsu](https://docs.mage.space/models/magejutsu.md), which edits a source clip rather than generating one. Magi 2.0 has no frames at all: every image it takes is a reference, beside up to 5 reference videos and 5 audio clips in the same generation.

Muse Video 2.0 has no frame setting: it works from references, and its Extend switch continues the first video you add from its last frame, with the same people, place, and sound. A video added with Extend off is restyled or edited instead.

## Longest unlimited clip by plan

The longest clip each model runs unlimited on each plan, at the resolution that allows it and at the model's base settings. Add-ons such as video LoRAs or reference videos may raise a run's price and move it to Gems. Gems means the model has no unlimited setting on that plan.

| Model | Basic | Pro | Pro Plus | Max |
| - | - | - | - | - |
| Cherry Mini | Gems | Gems | 5s at 480p | 8s at 480p |
| Cherry | Gems | Gems | 4s at 480p | 5s at 480p |
| Cherry Pro | Gems | Gems | Gems | 5s at 480p |
| Cherry 2 | Gems | Gems | Gems | 5s at 480p |
| Cherry 2 Pro | Gems | Gems | Gems | 4s at 480p |
| Seedance 2.0 Mini | Gems | Gems | 5s at 480p | 8s at 480p |
| Seedance 2.0 Fast | Gems | Gems | 4s at 480p | 5s at 480p |
| Seedance 2.0 | Gems | Gems | Gems | 5s at 480p |
| Seedance 2.5 Flash | Gems | Gems | Gems | 5s at 480p |
| Seedance 2.5 | Gems | Gems | Gems | 4s at 480p |
| Grok Video | Gems | Gems | 5s at 480p | 7s at 480p |
| Lemon | Gems | 3s at 480p | 7s at 480p | 11s at 480p |
| Lemon 2 | Gems | Gems | 5s at 480p | 7s at 480p |
| Wan 3.0 | Gems | 3s at 480p | 7s at 480p | 11s at 480p |
| HappyWan | Gems | Gems | 5s at 480p | 7s at 480p |
| Muse Video 2.0 | Gems | Gems | Gems | 4s at 720p |
| PixVerse 7.0 | Gems | 3s at 480p | 7s at 480p | 11s at 480p |
| Magi 2.0 | Gems | Gems | Gems | 4s at 1080p |
| LTX Video Distilled | Gems | Up to 480p | Up to 720p | Up to 720p |
| LTX Video Dev | Gems | Up to 480p | Up to 720p | Up to 720p |
| Melon | Gems | 5s at 540p | 10s at 540p | 16s at 540p |
| Melon Pro | Gems | 4s at 540p | 8s at 540p | 10s at 540p |
| MiniMax-H3 Turbo | Gems | 15s at 544p | 15s at 768p | 15s at 768p |
| Pika H3 Flex | Gems | 15s at 544p | 15s at 720p | 15s at 768p |
| MiniMax-H3 | Gems | 8s at 480p | 8s at 544p | 8s at 720p |
| Plum | Gems | Gems | Gems | 5s at 768p |
| Plum Max | Gems | Gems | 5s at 480p | 9s at 480p |
| Plum Fast | Gems | 5s at 480p | 11s at 480p | 15s at 480p |
| Wan Video v2.2 | Gems | Up to 480p | Up to 720p | Up to 720p |
| Wan Video v2.2 Lightning | Gems | Up to 480p | Up to 720p | Up to 720p |


This documentation is built and hosted on [Mintlify](https://mintlify.com), a developer documentation platform.