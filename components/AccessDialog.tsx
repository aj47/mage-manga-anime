"use client";

import { useEffect, useRef, useState } from "react";
import { onAccessCodeNeeded } from "@/lib/client/api";

/** Shown only when the deployment sets ACCESS_CODE and a generation is refused without it. */
export function AccessDialog() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const resolver = useRef<((code: string | null) => void) | null>(null);

  useEffect(() => {
    onAccessCodeNeeded(
      () =>
        new Promise((resolve) => {
          resolver.current = resolve;
          setOpen(true);
        }),
    );
    return () => onAccessCodeNeeded(undefined);
  }, []);

  if (!open) return null;
  const close = (value: string | null) => {
    resolver.current?.(value);
    resolver.current = null;
    setOpen(false);
    setCode("");
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/80 p-5 backdrop-blur-sm">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          close(code.trim() || null);
        }}
        className="w-full max-w-sm animate-rise rounded-2xl border border-ash bg-coal p-6"
      >
        <h2 className="font-display text-2xl uppercase tracking-wide">Access code</h2>
        <p className="mt-2 text-sm text-fog">
          Every generation on this demo spends real credits, so it needs the code you were sent.
        </p>
        <input
          type="password"
          autoComplete="off"
          autoFocus
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="Code"
          className="mt-4 w-full rounded-lg border border-ash bg-ink px-3 py-2.5 outline-none focus:border-fog"
        />
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => close(null)} className="rounded-full px-4 py-2 text-sm text-fog">
            Cancel
          </button>
          <button type="submit" className="rounded-full bg-seal px-4 py-2 text-sm font-medium text-white">
            Continue
          </button>
        </div>
      </form>
    </div>
  );
}
