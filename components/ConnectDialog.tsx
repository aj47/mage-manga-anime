"use client";

import { useState } from "react";
import { ApiError } from "@/lib/client/api";
import { connect, useAccount } from "@/lib/client/account";
import { localProjectCount } from "@/lib/client/sync";

/**
 * Connects a Mage account by its API key. Mage has no sign-in for other apps, so the key is
 * the sign-in: it is checked with Mage, then kept sealed in a cookie in this browser only.
 */
export function ConnectDialog({ onClose }: { onClose: () => void }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const scenes = localProjectCount();
  const { library } = useAccount();

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/80 p-5 backdrop-blur-sm" onClick={onClose}>
      <form
        onClick={(event) => event.stopPropagation()}
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError(undefined);
          try {
            await connect(key.trim());
            onClose();
          } catch (e) {
            setError(e instanceof ApiError ? e.message : "Could not connect. Try again.");
          } finally {
            setBusy(false);
          }
        }}
        className="w-full max-w-md animate-rise rounded-2xl border border-ash bg-coal p-6"
      >
        <h2 className="font-display text-2xl uppercase tracking-wide">Connect Mage</h2>
        <ul className="mt-3 space-y-1.5 text-sm text-paper/80">
          <li>Generations use your own gems.</li>
          <li>Characters you save go to your Mage account, where their portraits never expire.</li>
          {library ? (
            <li>Your scenes and stories are saved to your account and open on any device with the same key.</li>
          ) : (
            <li>Your scenes stay in this browser.</li>
          )}
        </ul>
        <label className="mt-4 block text-sm text-fog" htmlFor="mage-key">
          API key from{" "}
          <a className="underline" href="https://www.mage.space/api?tab=api-keys" target="_blank" rel="noreferrer">
            mage.space → API → API Keys
          </a>
        </label>
        <input
          id="mage-key"
          type="password"
          autoComplete="off"
          autoFocus
          value={key}
          onChange={(event) => setKey(event.target.value)}
          placeholder="mage_sk_…"
          className="mt-1.5 w-full rounded-lg border border-ash bg-ink px-3 py-2.5 font-mono text-sm outline-none focus:border-fog"
        />
        <p className="mt-2 text-xs text-fog">
          The key is kept encrypted in a cookie in this browser and sent only to Mage. Koma does not store it.
          {library && scenes > 0 && ` The ${scenes === 1 ? "scene" : `${scenes} scenes`} in this browser will be added to your account.`}
        </p>
        {error && (
          <p role="alert" className="mt-2 text-sm text-orange-300">
            {error}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-full px-4 py-2 text-sm text-fog">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || key.trim().length < 10}
            className="rounded-full bg-seal px-4 py-2 text-sm font-medium text-ink disabled:opacity-50"
          >
            {busy ? "Checking…" : "Connect"}
          </button>
        </div>
      </form>
    </div>
  );
}
