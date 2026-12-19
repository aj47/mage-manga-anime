import { FolderOpen, Plus, X } from "lucide-react";
import { useAccount } from "@/lib/client/account";
import { ask } from "@/lib/client/confirm";
import { openProject, removeProject } from "@/lib/client/store";
import { outcomes } from "@/lib/outcomes";
import type { Project } from "@/lib/types";

export function SceneLibrary({ recents, onCreate }: { recents: Project[]; onCreate: () => void }) {
  const stats = outcomes(recents);
  const account = useAccount();
  return (
    <main className="shell library">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="section-title">My scenes</h1>
        <button className="primary" onClick={onCreate}>
          <Plus size={17} /> New scene
        </button>
      </header>
      {recents.length === 0 ? (
        <div className="empty-library">
          <FolderOpen size={36} className="mx-auto mb-4 text-seal" />
          <h2 className="text-xl font-semibold">Your library is empty</h2>
          <p className="mt-2 text-sm text-fog">Create a scene or open an example project to keep it here.</p>
        </div>
      ) : (
        <section className="mt-12 animate-rise">
          <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(135px,1fr))] gap-5 pb-2">
            {recents.map((project) => {
              const busy =
                project.preparingCast ||
                (!project.script && !project.error) ||
                project.sheets?.some((s) => s?.status === "pending") ||
                project.versions.some((v) => v.status === "pending") ||
                Object.values(project.films).some((f) => f.status === "pending" || !!f.repaint);
              const page = [...project.versions].reverse().find((v) => v.url);
              return (
                <li key={project.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => {
                      openProject(project.id);
                      window.scrollTo(0, 0);
                    }}
                    className="block w-full text-left"
                  >
                    <span className="tone block aspect-[2/3] overflow-hidden rounded-md bg-paper">
                      {page?.url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={page.url} alt="" className="size-full object-cover" loading="lazy" />
                      )}
                    </span>
                    <span className="mt-2 line-clamp-2 text-sm text-paper/85 group-hover:text-paper">
                      {busy && <b className="block text-seal">In progress</b>}
                      {project.series && <b className="block font-medium text-paper/80">Page {project.series.page}</b>}
                      {project.script?.title ?? project.idea}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label="Remove scene"
                    disabled={busy}
                    onClick={() => {
                      void ask({
                        title: "Remove this scene?",
                        body: `Its storyboard, pages and saved takes are removed from this browser${
                          account.connected ? " and your account" : ""
                        }. This cannot be undone.`,
                        confirm: "Remove",
                        danger: true,
                      }).then((go) => go && removeProject(project.id));
                    }}
                    className="absolute right-1 top-1 rounded-full bg-ink/80 p-1 text-paper sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <X className="size-3" />
                  </button>
                </li>
              );
            })}
          </ul>
          {stats.median !== null && (
            <details className="mt-4 max-w-2xl text-sm text-fog">
              <summary>Studio stats · this browser only</summary>
              <dl className="my-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ["Median to first page", stats.median + "s"],
                  ["First renders kept", stats.firstKept + " / " + stats.first],
                  ["Edits confirmed", stats.confirmed + " / " + stats.reviewed],
                  ["Gems per kept take", stats.perFilm?.toLocaleString() ?? "—"],
                ].map(([name, value]) => (
                  <div key={name}>
                    <dt className="text-xs">{name}</dt>
                    <dd className="text-xl text-paper">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs">
                Includes review time and completed jobs in these scenes. Keep marks a favorite. Edit results come from
                your answers. Costs require a reported price for every completed job. Examples and mock jobs are
                excluded.
              </p>
            </details>
          )}
        </section>
      )}
    </main>
  );
}
