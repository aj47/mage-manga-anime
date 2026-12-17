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

# Which model should I use?

> Pick a Mage model by what you are making: photoreal portraits, anime, consistent characters, video with sound, the cheapest unlimited video, or the longest clip.

Find your job below and start with the model named against it. Every pick reflects the model definitions, so plan gating and feature support match the app.

## For making images

| What you want | Start with | Why |
| - | - | - |
| A photoreal portrait | Guava 2 Pro | Mage's photorealism line at its higher-quality setting. Guava 2 is the faster sibling for iterating. |
| The same face across many images | Mango 4 with Characters | Built for character consistency, with Characters and References. |
| Anime or illustration | Anima, or an Illustrious checkpoint | Anima is anime-tuned and takes LoRAs. Illustrious and Pony checkpoints bring the community fine-tune catalog. |
| An edit to an image you already have | Mango 4 or Flux 2 | Mango 4 for precise edits with a Character; Flux 2 for edits from up to 3 input images. |
| A prompt written as instructions | GPT Image 2 or Nano Banana 3 | Both follow instruction-style prompts and edit an input image. Their labs' safety filters apply. |
| Text in the image, or a precise edit | Nano Banana 3 | Google's newest and most precise model: swap a headline, recolor an object with an exact hex code, or restyle text by naming a font, and the rest of the image stays put. Unlimited from Pro Plus at 1K. Google's safety filter applies. |
| A sticker, logo, icon, or product cutout | Nano Banana 3 with a transparent background | Set Background to Transparent for a PNG with no background, up to 4K, ready to place on anything. |
| The largest image, for print | Nano Banana 3 at 8K | About 67 megapixels, in about a minute, on Gems. |
| ByteDance's Seedream | Seedream 5.5 | Detailed scenes, realistic skin and light, and readable text and edits. Seedream 5.0 Flash drafts fast, and Seedream 5.5 reaches 4K. A strict filter applies. |
| An animated GIF file | GPT Image 2.6 | Makes a real `.gif` of 2 to 16 frames from a prompt or a reference image. For longer clips, use a video model. |
| 4K detail, or a scene from many images | MiniMax H3 Image | Open-weights from MiniMax, renders natively at about 16 megapixels, and edits or combines up to 16 reference images, with Characters, References, and LoRAs. |
| Long, detailed prompts or Chinese text | MOSS-Image | Open-source, follows long prompts, renders English and Chinese text, and takes community LoRAs. Unlimited from Basic at 1K. |
| Speed above everything | Z-Image or Krea 2 Turbo | The fast, lightweight models, both unlimited from Basic at 1K. |
| Photoreal skin and tiny text | Mango 4 | The newest Mango: the most lifelike light and skin, the sharpest small text, and edits that stay clean over many rounds. Unlimited from Pro at 1K and 2K. |
| Fast drafts of a Character | Mango 3 Turbo | The faster, cheaper Mango 3, with Characters and References. Unlimited from Pro at 1K and 2K. |
| Unlimited images on the cheapest plan | Stable Diffusion, Flux 2, Chroma, Z-Image, MOSS-Image, or GPT Image 2 at Low quality | All run unlimited from Basic. |

## For making video

| What you want | Start with | Why |
| - | - | - |
| The best quality available | Cherry 2 Pro | Up to 29 reference images, 4K, and 30 seconds on Gems. Unlimited on Max is 4 seconds at 480p. |
| Cherry 2 Pro's generation, faster and cheaper | Cherry 2 | Clips up to 30 seconds at 480p or 720p for about two thirds of the price, with up to 10 reference images. Unlimited on Max is 5 seconds at 480p. |
| Every feature at once, with sound | Plum | Characters, References, Character Voices, and frame control, with audio on every clip. Plum Max starts unlimited on Pro Plus. |
| Quality and price balanced | Lemon | Every video input type, unlimited from Pro, and clips up to 30 seconds on Gems. |
| A whole scene in one take, only on Mage | Lemon 2 | One continuous take up to 45 seconds, 21:9 ultrawide, and up to 50 reference images, unlimited from Pro Plus. |
| The cheapest unlimited video | Melon, Lemon, or MiniMax-H3 Turbo | All run unlimited from Pro (480p on Lemon and MiniMax-H3 Turbo, 540p on Melon). |
| The longest unlimited clip | MiniMax-H3 Turbo or Melon | MiniMax-H3 Turbo runs 15 seconds at up to 544p unlimited from Pro. Melon reaches 16 seconds at 540p on Max. |
| The longest single clip, or many references | HappyWan | Clips up to 45 seconds on Gems, with up to 50 reference images, 10 reference videos, and 10 audio clips, or a first or last frame. Unlimited from Pro Plus, up to 5 seconds at 480p. Alibaba's strict filter applies. |
| A clip you already have, carried on | Muse Video 2.0 | Extend continues your clip from its last frame with the same people, place, and sound, 4 to 30 seconds at 720p. Gems on every plan, except 4-second clips with no video added on Max. Meta's content checks apply. |
| A video restyled or edited | Muse Video 2.0 | Restyles a clip as anime, watercolor, or film, swaps what is in it, or changes the camera, keeping the motion and, if you ask, the sound. |
| Many references in one clip | HappyWan | Clips up to 45 seconds on Gems, with up to 50 reference images, 10 reference videos, and 10 audio clips, or a first or last frame. Unlimited from Pro Plus, up to 5 seconds at 480p. Alibaba's strict filter applies. |
| A one-minute clip, or 2K video | PixVerse 7.0 | Clips up to 60 seconds and up to 2K on Gems, from text, a first frame, or up to 30 reference images, 5 videos, and 5 audio clips. Unlimited from Pro at 3 seconds at 480p. PixVerse's content filter applies. |
| Images, video, and audio references together | Magi 2.0 | Up to 10 reference images, 5 reference videos, and 5 audio clips in one clip, at native 1080p with sound, 4 to 30 seconds. References add nothing to the price. Unlimited on Max at 4 seconds. |
| Anime video | Melon or Melon Pro | Anime-tuned, unlimited from Pro. |
| A character carried from image into video | Plum, Lemon, Melon, MiniMax-H3, the Cherry line, or Grok Video | All take Characters and References. |
| Control over the opening and closing frame | Plum, Lemon, Melon, or MiniMax-H3 | These take a first and last frame. On the Mage models it is a separate mode from Characters and References. |
| A video you already have, recast | Magejutsu | Keeps the motion, camera, cuts, and sound of your clip and recasts it with up to 30 references. Gems on every plan. |
| Movement copied from a video you supply | Magejutsu, in motion transfer mode | Replaces Motion Control, which is being retired. Magejutsu Feather is the cheapest way to run it. |
| A cheaper way to Cherry quality | Cherry Mini | The same line at a lower Gem cost, unlimited from Pro Plus. |

## For making audio

Audio generation starts on Seed Audio 1.5, the default, for anything with a voice: dialogue, narration over a scene, a voice for a Character, a song from your own lyrics, and new voices for a video you already have, in clips of 5 seconds to 6 minutes. Seed Audio 1.5 always puts a voice in the result, so music with no voice and sound effects or ambience on their own go to Seed Audio 1.0. Clips up to 10 seconds run unlimited from Basic, 30 seconds from Pro, 60 and 90 seconds from Pro Plus, and 120 seconds on Max; longer clips and video dubbing use Gems. For a voice that should recur across video clips, set it up as a Character Voice and use a model that supports voices. See [Seed Audio](https://docs.mage.space/models/seed-audio.md) and [Character Voices](https://docs.mage.space/features/character-voices.md).

To read a script aloud, use [Seed TTS](https://docs.mage.space/models/seed-tts.md), Mage's text-to-speech model: 37 voices, 100+ languages, and audio tags like `[whispering]` or `[laughs]` that set the emotion and delivery line by line, at a few Gems per hundred characters. [Eleven Speech](https://docs.mage.space/models/eleven-speech.md) is the ElevenLabs alternative, with its own voices and sound cues like `[door slams]`. For full songs with vocals, up to 5 minutes, use [Eleven Music](https://docs.mage.space/models/eleven-music.md), which writes its own lyrics from a description, or [MiniMax Music 3](https://docs.mage.space/models/minimax-music-3.md), which sings the lyrics you write and takes LoRAs.

## Other factors

Your plan sets which models run unlimited. Every model can also be run with Gems on any account, including Free, so a model above your tier does not lock you out. See [how Gems work](https://docs.mage.space/plans/how-gems-work.md).

Models run by their lab carry their own filters. GPT Image 2, Grok Image, Grok Video, Nano Banana 3, Nano Banana 2, Wan 3.0, HappyWan, Muse Video 2.0, PixVerse 7.0, Seedance, and Seedream are run by OpenAI, xAI, Google, Alibaba, Meta, PixVerse, and ByteDance, and their content rules apply on Mage as they do elsewhere. Magi 2.0 (Sand AI's model) runs with a strict content filter that Mage cannot override.


This documentation is built and hosted on [Mintlify](https://mintlify.com), a developer documentation platform.