"use client";

import { useEffect, useRef, useState } from "react";
import { onAsk, type Ask } from "@/lib/client/confirm";

/** The app's own dialog for a yes-or-no decision, in place of the browser's alert box. */
export function ConfirmDialog() {
  const [question, setQuestion] = useState<Ask | null>(null);
  const resolver = useRef<((go: boolean) => void) | null>(null);

  useEffect(() => {
    onAsk(
      (next) =>
        new Promise((resolve) => {
          // A question still open is answered "no" by the one that replaces it.
          resolver.current?.(false);
          resolver.current = resolve;
          setQuestion(next);
        }),
    );
    return () => onAsk(undefined);
  }, []);

  const close = (go: boolean) => {
    resolver.current?.(go);
    resolver.current = null;
    setQuestion(null);
  };

  useEffect(() => {
    if (!question) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [question]);

  if (!question) return null;
  return (
    <div
      className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-ink/80 p-4 backdrop-blur-sm"
      onMouseDown={(event) => event.target === event.currentTarget && close(false)}
    >
      <div role="alertdialog" aria-modal="true" aria-label={question.title} className="w-full max-w-md animate-rise rounded-2xl border border-ash bg-coal p-5">
        <h2 className="font-display text-2xl uppercase leading-tight tracking-wide">{question.title}</h2>
        {question.body && <div className="mt-3 text-sm text-fog">{question.body}</div>}
        <div className="mt-5 flex justify-end gap-2">
          {/* Cancel takes the focus, so a stray Enter never spends gems or removes anything. */}
          <button type="button" autoFocus onClick={() => close(false)} className="rounded-full px-4 py-2 text-sm text-fog transition hover:text-paper">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => close(true)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition hover:brightness-110 ${
              question.danger ? "border border-seal text-seal" : "bg-seal text-ink"
            }`}
          >
            {question.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
