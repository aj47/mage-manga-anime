"use client";

import { Brand } from "./Brand";
import { Guide } from "./StudioDialog";
import { Plus, CircleHelp, FolderOpen, PenLine, Plug, ScrollText } from "lucide-react";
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
  const [guide, setGuide] = useState(false);
  const [library, setLibrary] = useState(false);
  function home(showLibrary = false) {
    if (project) openProject(null);
    setLibrary(showLibrary);
    window.scrollTo(0, 0);
  }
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
  // A guest who tries to generate on a bring-your-own-key deployment is asked to connect.
  useEffect(() => {
    const ask = () => setConnecting(true);
    window.addEventListener("koma:connect", ask);
    return () => window.removeEventListener("koma:connect", ask);
  }, []);

  return (
    <>
      <header className="masthead">
        <div className="shell masthead-inner">
          <button
            type="button"
            onClick={() => home()}
            className="flex items-baseline gap-2 rounded-sm outline-offset-4"
            aria-label="Koma home"
          >
            <Brand />
          </button>
          {!project && (
            <nav className="studio-nav" aria-label="Studio">
              <button aria-current={!library ? "page" : undefined} onClick={() => home()}>
                <PenLine size={16} /> Create
              </button>
              <button aria-current={library ? "page" : undefined} onClick={() => home(true)}>
                <FolderOpen size={17} /> My scenes
              </button>
            </nav>
          )}
          <div className="account-tools">
            <button className="help-link" aria-label="How it works" onClick={() => setGuide(true)}>
              <CircleHelp size={17} />
              <span>How it works</span>
            </button>
            <a className="help-link" href="/decisions">
              <ScrollText size={17} />
              <span>Decisions</span>
            </a>
            {account.connected ? (
              <span className="flex items-center gap-2 text-sm text-fog">
                <span
                  title={
                    unsynced
                      ? "Some changes are not saved to your account yet. They are safe in this browser and will be retried."
                      : "Connected to your Mage account"
                  }
                >
                  Mage{account.gems !== null && ` · ${account.gems.toLocaleString()} gems`}
                  {unsynced && " · not synced"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      confirm(
                        "Disconnect this browser from your Mage account? Your scenes stay in your account and in this browser.",
                      )
                    )
                      void disconnect();
                  }}
                  className="rounded-full border border-ash px-2.5 py-1 text-xs transition hover:border-fog"
                >
                  Disconnect
                </button>
              </span>
            ) : (
              account.canConnect && (
                <button
                  type="button"
                  onClick={() => setConnecting(true)}
                  title="Generate with your own Mage gems and save characters to your Mage account"
                  className="connect-button"
                >
                  <Plug size={16} />
                  {account.expired ? "Reconnect Mage" : preview ? "Connect Mage to create" : "Connect Mage"}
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
                onClick={() => home()}
                className="flex items-center gap-1.5 rounded-full border border-ash px-3.5 py-1.5 text-sm text-paper transition hover:border-fog"
              >
                <Plus className="size-4" />
                New scene
              </button>
            )}
          </div>
        </div>
      </header>
      {guide && <Guide onClose={() => setGuide(false)} />}
      {mock && (
        // Said loudly, because a sample comic that ignores the prompt looks like a bug.
        <p
          role="status"
          className="mx-auto mb-2 w-fit max-w-[92vw] rounded-full border border-seal/50 bg-seal/10 px-4 py-1.5 text-center text-sm"
        >
          <b className="font-medium text-seal">Test mode.</b> Every page is the same sample comic with its own cast,
          whatever you write, and nothing is spent. Restart the server without MAGE_MOCK=1 to draw from your prompt.
        </p>
      )}
      {unsaved && (
        <p role="alert" className="mx-auto bg-orange-900 p-2 text-sm">
          Browser storage is full or unavailable. Download your work before closing this tab.
        </p>
      )}
      {hydrated &&
        (project ? (
          <Workspace key={project.id} project={project} />
        ) : (
          <Composer
            library={library}
            onCreate={() => home()}
            recents={projects}
            preview={preview && !account.connected}
            mock={mock}
            onConnect={() => setConnecting(true)}
          />
        ))}
      <AccessDialog />
      <ConfirmDialog />
      {connecting && <ConnectDialog onClose={() => setConnecting(false)} />}
    </>
  );
}
