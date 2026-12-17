"use client";

import { Plus } from "lucide-react";
import { openProject, useHydrated, useStore } from "@/lib/client/store";
import { AccessDialog } from "./AccessDialog";
import { Composer } from "./Composer";
import { Workspace } from "./Workspace";

export function Studio() {
  const hydrated = useHydrated();
  const { projects, activeId } = useStore();
  const project = projects.find((p) => p.id === activeId);

  return (
    <>
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
        <button
          type="button"
          onClick={() => openProject(null)}
          className="flex items-baseline gap-2 rounded-sm outline-offset-4"
          aria-label="Koma home"
        >
          <span className="font-display text-2xl leading-none tracking-wide">KOMA</span>
          <span className="text-xs text-fog">コマ</span>
        </button>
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
      </header>
      {hydrated && (project ? <Workspace key={project.id} project={project} /> : <Composer recents={projects} />)}
      <AccessDialog />
    </>
  );
}
