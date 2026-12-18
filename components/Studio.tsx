"use client";

import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { openProject, useHydrated, useStore } from "@/lib/client/store";
import { accessHeaders } from "@/lib/client/api";
import { AccessDialog } from "./AccessDialog";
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
  useEffect(() => {
    let revision = 0;
    function refresh() {
      const id = ++revision;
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
          {balance !== null && (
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
    </>
  );
}
