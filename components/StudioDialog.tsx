import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

export function StudioDialog({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`studio-dialog ${wide ? "theatre" : ""}`}
      aria-label={title}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div>
        <header className="mb-5 flex items-center justify-between gap-4">
          <h2 className="font-display text-2xl uppercase sm:text-4xl">{title}</h2>
          <button className="round-control" aria-label="Close" onClick={onClose}>
            <X size={19} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function Guide({ onClose }: { onClose: () => void }) {
  return (
    <StudioDialog title="How Koma works" onClose={onClose}>
      <ol className="grid gap-5">
        {[
          [
            "Write a scene",
            "Describe the action, add characters and choose a look. Each page tells one scene in four to six panels.",
          ],
          [
            "Direct the page",
            "Choose Storyboard first to review the cast and panels before drawing. Once drawn, select a panel and describe your changes.",
          ],
          [
            "Animate it",
            "Review your shots or render a draft before the final film. Tap a manga panel to jump to its shot. Download both the page and the film.",
          ],
        ].map(([heading, body], index) => (
          <li className="flex gap-4" key={heading}>
            <span className="font-display text-2xl text-seal">0{index + 1}</span>
            <div>
              <h3 className="font-semibold">{heading}</h3>
              <p className="mt-1 text-sm leading-relaxed text-fog">{body}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-6 border-t border-ash pt-4 text-sm text-fog">
        Gallery scenes are free to explore. Drawing and rendering use Mage gems.
      </p>
    </StudioDialog>
  );
}
