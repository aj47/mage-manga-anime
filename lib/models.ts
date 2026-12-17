/**
 * The Mage models this app can use, with the exact fields each endpoint takes.
 * The active pair is chosen by env so the bake-off winner is a config change, not a code change.
 */
interface ModelPreset {
  /** Path segment in POST /v1/{architecture}/generate. */
  architecture: string;
  params: Record<string, unknown>;
}

interface VideoPreset extends ModelPreset {
  /** Clip lengths the model accepts, in seconds. */
  durations: number[];
  /** The model's cheapest resolution token, for drafts and bake-off runs. */
  draft: string;
  /** Whether the model accepts `first_image` to start a shot on a given frame. */
  firstFrame: boolean;
}

export const PAGE_MODELS: Record<string, ModelPreset> = {
  "nano-banana-3": {
    architecture: "nano_banana_v2",
    params: { model_id: "nano-banana-v3", aspect_ratio: "2:3", resolution: "2K", thinking_level: "high" },
  },
  "seedream-5.5": {
    architecture: "seedream",
    params: { model_id: "seedream-5.5", aspect_ratio: "2:3", resolution: "2K" },
  },
  "mango-4": {
    architecture: "mango",
    params: { model_id: "mango-v4", aspect_ratio: "2:3", resolution: "2K" },
  },
  "gpt-image-2.6": {
    architecture: "gpt_image_2",
    params: { model_id: "gpt-image-2.6-sunburst", aspect_ratio: "2:3", resolution: "2K", quality: "high" },
  },
};

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * Video models. `params.resolution` is each model's best setting, `draft` its cheapest.
 * `firstFrame` models can start a shot on a given image; the others only take references.
 */
const video = (
  architecture: string,
  model_id: string,
  resolution: string,
  draft: string,
  durations: number[],
  firstFrame: boolean,
  extra: Record<string, unknown> = {},
): VideoPreset => ({
  architecture,
  params: { model_id, aspect_ratio: "16:9", resolution, ...extra },
  durations,
  draft,
  firstFrame,
});

export const VIDEO_MODELS: Record<string, VideoPreset> = {
  "cherry-2-pro": video("cherry", "cherry-2-pro", "1080p", "480p", [4, 5, 8, 10, 15, 20, 25, 30], false),
  "cherry-2": video("cherry", "cherry-2", "720p", "480p", [4, 5, 8, 10, 15, 20, 25, 30], false),
  "seedance-2.5": video("seedance", "seedance-2.5", "1080p", "480p", [4, 5, 8, 10, 15, 20, 25, 30], false),
  plum: video("plum", "plum", "2K", "768P", range(4, 15), true),
  "plum-max": video("plum", "plum-max", "768P", "480P", range(5, 15), true),
  "lemon-2": video("lemon", "lemon-2", "1080p", "480p", range(2, 45), true, { audio: true }),
  "melon-pro": video("melon", "melon-pro", "1080p", "540p", [3, 4, 5, 6, 8, 10, 16], true, { generate_audio: true }),
  "wan-3": video("wan_3", "wan-3.0", "1080p", "480p", range(2, 30), true, { audio: true }),
  happywan: video("happywan", "happywan", "1080p", "480p", range(2, 45), true, { audio: true }),
  "pixverse-7": video("pixverse_video", "pixverse-7.0", "1080p", "480p", range(3, 60), true, { audio: true }),
  "minimax-h3": video("minimax_h3", "minimax-h3", "768p", "480p", range(5, 8), true),
  "magi-2": video("magi", "magi-2.0", "1080p", "1080p", range(4, 30), false),
  "muse-2": video("muse_video", "muse-video-2.0", "720p", "720p", range(4, 30), false),
  "grok-video": video("grok_video", "grok-imagine-video", "720p", "480p", range(1, 15), false),
};

export function pageModel() {
  return PAGE_MODELS[process.env.PAGE_MODEL ?? ""] ?? PAGE_MODELS["gpt-image-2.6"];
}

/** The colourist for the film's colour key. Nano Banana 3 keeps the layout and costs half as much as the page model. */
export function colourModel() {
  return PAGE_MODELS[process.env.COLOUR_MODEL ?? ""] ?? PAGE_MODELS["nano-banana-3"];
}

export function videoModel(): VideoPreset {
  const model = VIDEO_MODELS[process.env.VIDEO_MODEL ?? ""] ?? VIDEO_MODELS["cherry-2"];
  // Resolution is the main cost lever (video is priced per second and per resolution).
  const resolution = process.env.VIDEO_RESOLUTION;
  return resolution ? { ...model, params: { ...model.params, resolution } } : model;
}

/** About 2.5 seconds a panel, capped, snapped to a length the model accepts. */
export function filmSeconds(panels: number, model: VideoPreset) {
  const cap = Number(process.env.VIDEO_MAX_SECONDS ?? 15);
  const target = Math.min(cap, panels * 2.5);
  return model.durations.reduce((best, d) => (Math.abs(d - target) < Math.abs(best - target) ? d : best));
}
