import { ArrowUpRight, ChevronLeft, ChevronRight, Wind, Play, Shuffle } from "lucide-react";
import { useState } from "react";
import { galleryMedia, GALLERY } from "@/lib/gallery";
import { openExample } from "@/lib/client/actions";
import { hasExample } from "@/lib/examples";
import { Playback } from "./Playback";
import { StudioDialog } from "./StudioDialog";

type Scene = (typeof GALLERY)[number];

export function Backdrop({ scene, paused }: { scene: Scene; paused: boolean }) {
  // For the narrow portrait crop, use a close-up from the same film.
  const portrait = scene.slug === "barista" ? "kf-3" : scene.slug === "market" ? "kf-2" : null;
  const rain = scene.slug === "storm" || scene.slug === "quiet";
  return (
    <div className="backdrop" data-paused={paused} aria-hidden="true">
      <div key={scene.slug} className="artwork" data-scene={scene.slug}>
        <picture>
          {portrait && <source media="(max-width: 530px)" srcSet={`/gallery/${scene.slug}/${portrait}.jpg`} />}
          <img src={galleryMedia(scene.slug).posterUrl} alt="" fetchPriority="high" />
        </picture>
        <div className={rain ? "rain" : "embers"}>
          {Array.from({ length: 34 }, (_, i) => (
            <i
              key={i}
              style={{
                left: ((i * 37) % 101) + "%",
                animationDelay: -(i % 9) * 0.43 + "s",
                animationDuration: (rain ? 0.65 + (i % 5) * 0.14 : 5 + (i % 6)) + "s",
                opacity: 0.18 + (i % 5) * 0.1,
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function Spotlight({
  choice,
  change,
  play,
  paused,
  toggle,
}: {
  choice: number;
  change: (index: number) => void;
  play: () => void;
  paused: boolean;
  toggle: () => void;
}) {
  const step = (by: number) => change((choice + by + GALLERY.length) % GALLERY.length);
  return (
    <div className="spotlight">
      <button
        className="motion-switch"
        aria-label="Background motion"
        title="Animate the artwork and preview films on hover"
        aria-pressed={!paused}
        onClick={toggle}
      >
        <Wind size={15} /> Motion {paused ? "off" : "on"}
      </button>
      <button className="feature-play" onClick={play} aria-label={`Play ${GALLERY[choice].title}`}>
        <span className="play-disc">
          <Play size={21} fill="currentColor" />
        </span>
        <span key={choice} aria-live="polite" className="feature-title">
          <span className="eyebrow">Featured scene</span>
          <strong>{GALLERY[choice].title}</strong>
        </span>
      </button>
      <div className="feature-controls">
        <button className="round-control" aria-label="Previous scene" onClick={() => step(-1)}>
          <ChevronLeft size={19} />
        </button>
        <button className="round-control" aria-label="Next scene" onClick={() => step(1)}>
          <ChevronRight size={19} />
        </button>
      </div>
    </div>
  );
}

function SceneCard({ scene, play, paused }: { scene: Scene; play: () => void; paused: boolean }) {
  const [hovered, setHovered] = useState(false);
  return (
    <button
      className="gallery-card"
      onClick={play}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
      aria-label={`Preview ${scene.title}`}
    >
      <span className="still">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={galleryMedia(scene.slug).posterUrl} alt="" />
        {hovered && !paused && <video src={galleryMedia(scene.slug).filmUrl} autoPlay playsInline muted loop />}
        <span className="card-play">
          <Play size={12} fill="currentColor" />
        </span>
        <span className="runtime">0:{scene.seconds}</span>
      </span>
      <strong>{scene.title}</strong>
    </button>
  );
}

export function Gallery({ play, paused }: { play: (index: number) => void; paused: boolean }) {
  return (
    <section className="shell gallery">
      <h2 className="section-title">Made with Koma</h2>
      <div className="gallery-strip">
        {GALLERY.map((scene, index) => (
          <SceneCard paused={paused} key={scene.slug} scene={scene} play={() => play(index)} />
        ))}
      </div>
    </section>
  );
}

export function Screening({ scene, close, remix }: { scene: Scene; close: () => void; remix: () => void }) {
  return (
    <StudioDialog title={scene.title} onClose={close} wide>
      <Playback playOnOpen item={{ ...scene, ...galleryMedia(scene.slug) }} />
      <div className="screening-actions">
        <a href={"/s#g=" + scene.slug} className="flex items-center gap-1 text-sm text-fog hover:text-paper">
          Open example <ArrowUpRight size={15} />
        </a>
        {hasExample(scene.slug) && (
          <button
            className="secondary"
            onClick={() => {
              if (openExample(scene.slug)) window.scrollTo(0, 0);
            }}
          >
            See how it was made
          </button>
        )}
        <button className="primary" onClick={remix}>
          <Shuffle size={16} /> Remix this scene
        </button>
      </div>
    </StudioDialog>
  );
}
