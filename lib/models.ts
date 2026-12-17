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

/** Every model here takes the manga page as a reference image (`image`), not as a first frame. */
export const VIDEO_MODELS: Record<string, VideoPreset> = {
  "cherry-2-pro": {
    architecture: "cherry",
    params: { model_id: "cherry-2-pro", aspect_ratio: "16:9", resolution: "720p" },
    durations: [4, 5, 8, 10, 15, 20, 25, 30],
    draft: "480p",
  },
  "cherry-2": {
    architecture: "cherry",
    params: { model_id: "cherry-2", aspect_ratio: "16:9", resolution: "720p" },
    durations: [4, 5, 8, 10, 15, 20, 25, 30],
    draft: "480p",
  },
  "seedance-2.5": {
    architecture: "seedance",
    params: { model_id: "seedance-2.5", aspect_ratio: "16:9", resolution: "720p" },
    durations: [4, 5, 8, 10, 15, 20, 25, 30],
    draft: "480p",
  },
  "lemon-2": {
    architecture: "lemon",
    params: { model_id: "lemon-2", aspect_ratio: "16:9", resolution: "720p", audio: true },
    durations: range(2, 45),
    draft: "480p",
  },
  "melon-pro": {
    architecture: "melon",
    params: { model_id: "melon-pro", aspect_ratio: "16:9", resolution: "720p", generate_audio: true },
    durations: [3, 4, 5, 6, 8, 10, 16],
    draft: "540p",
  },
  plum: {
    architecture: "plum",
    params: { model_id: "plum", aspect_ratio: "16:9", resolution: "768P" },
    durations: range(4, 15),
    draft: "768P",
  },
  "minimax-h3": {
    architecture: "minimax_h3",
    params: { model_id: "minimax-h3", aspect_ratio: "16:9", resolution: "720p" },
    durations: range(5, 8),
    draft: "480p",
  },
  "magi-2": {
    architecture: "magi",
    params: { model_id: "magi-2.0", aspect_ratio: "16:9", resolution: "1080p" },
    durations: range(4, 30),
    draft: "1080p",
  },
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
