"use client";

import { Plus } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { openProject, useHydrated, useStore } from "@/lib/client/store";
import { accessHeaders } from "@/lib/client/api";
import { AccessDialog } from "./AccessDialog";
import { ConnectDialog } from "./ConnectDialog";
import { disconnect, refreshAccount, useAccount } from "@/lib/client/account";
import { flushSync, onSyncState, syncFailed } from "@/lib/client/sync";
import { Composer } from "./Composer";
import { ConfirmDialog } from "./ConfirmDialog";
import { Workspace } from "./Workspace";

export function Studio() {
  const hydrated = useHydrated();
  const { projects, activeId, unsaved } = useStore();
  const project = projects.find((p) => p.id === activeId);

  const [mock, setMock] = useState(false);
  const [preview, setPreview] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);
  const account = useAccount();
  const [connecting, setConnecting] = useState(false);
  const unsynced = useSyncExternalStore(onSyncState, syncFailed, () => false);
  useEffect(() => {
    window.addEventListener("pagehide", flushSync);
    return () => window.removeEventListener("pagehide", flushSync);
  }, []);
  useEffect(() => {
    let revision = 0;
    function refresh() {
      const id = ++revision;
      void refreshAccount();
      fetch("/api/account", { headers: accessHeaders() })
        .then((res) => res.json())
        .then((data) => {
          if (id === revision) {
            setPreview(!!data.viewOnly);
            setMock(!!data.mock);
            setBalance(typeof data.remaining === "number" ? data.remaining : null);
          }
        })
        .catch(() => {});
    }
    refresh();
    window.addEventListener("koma:allowance", refresh);
    return () => {
      revision++;
      window.removeEventListener("koma:allowance", refresh);
    };
  }, []);

  return (
    <>
      <header className="mx-auto flex w-full max-w-[1400px] items-center justify-between px-5 py-5 sm:px-8">
        <button
          type="button"
          onClick={() => openProject(null)}
          className="flex items-baseline gap-2 rounded-sm outline-offset-4"
          aria-label="Koma home"
        >
          <span className="font-display text-2xl leading-none tracking-wide">KOMA</span>
          <span className="text-xs text-fog">コマ</span>
        </button>
        <div className="flex items-center gap-4">
          {preview && <span className="text-sm text-fog">View only</span>}
          {account.connected ? (
            <span className="flex items-center gap-2 text-sm text-fog">
              <span title={unsynced ? "Some changes are not saved to your account yet. They are safe in this browser and will be retried." : "Connected to your Mage account"}>
                Mage{account.gems !== null && ` · ${account.gems.toLocaleString()} gems`}
                {unsynced && " · not synced"}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (confirm("Disconnect this browser from your Mage account? Your scenes stay in your account and in this browser."))
                    void disconnect();
                }}
                className="rounded-full border border-ash px-2.5 py-1 text-xs transition hover:border-fog"
              >
                Disconnect
              </button>
            </span>
          ) : (
            account.canConnect &&
            account.library && (
              <button
                type="button"
                onClick={() => setConnecting(true)}
                title="Save your scenes and characters to your Mage account and generate with your own gems"
                className="rounded-full border border-ash px-3.5 py-1.5 text-sm transition hover:border-fog"
              >
                {account.expired ? "Reconnect Mage" : "Connect Mage"}
              </button>
            )
          )}
          {!account.connected && balance !== null && (
            <span className="text-sm text-fog" title="Remaining estimated shared demo allowance">
              Demo · {balance.toLocaleString()} gems
            </span>
          )}
          {project && (
            <button
              type="button"
              onClick={() => openProject(null)}
              className="flex items-center gap-1.5 rounded-full border border-ash px-3.5 py-1.5 text-sm text-paper transition hover:border-fog"
            >
              <Plus className="size-4" />
              New scene
            </button>
          )}
        </div>
      </header>
      {mock && (
        // Said loudly, because a sample comic that ignores the prompt looks like a bug.
        <p role="status" className="mx-auto mb-2 w-fit max-w-[92vw] rounded-full border border-seal/50 bg-seal/10 px-4 py-1.5 text-center text-sm">
          <b className="font-medium text-seal">Test mode.</b> Every page is the same sample comic with its own cast, whatever
          you write, and nothing is spent. Restart the server without MAGE_MOCK=1 to draw from your prompt.
        </p>
      )}
      {unsaved && (
        <p role="alert" className="mx-auto bg-orange-900 p-2 text-sm">
          Browser storage is full or unavailable. Download your work before closing this tab.
        </p>
      )}
      {hydrated &&
        (project ? <Workspace key={project.id} project={project} /> : <Composer recents={projects} preview={preview} mock={mock} />)}
      <AccessDialog />
      <ConfirmDialog />
      {connecting && <ConnectDialog onClose={() => setConnecting(false)} />}
    </>
  );
}
