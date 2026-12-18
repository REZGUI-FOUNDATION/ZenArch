// The agents-repo adapter plugin (P5-054): reads the shared agents repos the human named, through `gh api --method GET`,
// into memory only. Every 5 minutes and on demand, one refresh at a time. It writes nothing: no journal, audit, log or file.
import { readAgentsRepos } from "../../core/agents-repos.ts";
import type { Plugin, PluginContext } from "../../core/registry.ts";
import { ghProgram } from "../../core/repair/share-gh.ts";
import type { Gh } from "../../core/repair/share-gh.ts";
import { AgentsRepoReader } from "./read.ts";
import type { RepoView } from "./read.ts";

export const MANIFEST = {
  name: "agents-repo",
  version: "0.1.0",
  kind: "adapter-orchestrator",
  sensitivity: "S2",
  permissions: { fs: [], net: [], exec: ["gh api --method GET (configured repos only)"], actions: [] },
} as const;

export interface AgentsRepoPluginOptions { home: string; gh?: Gh; now?: () => Date; everyMs?: number; /** Called with every finished read; the server reacts here, so the plugin never talks to a channel (rule 14). */ onRead?: (views: RepoView[]) => void }
export interface AgentsRepoPlugin extends Plugin { view(): RepoView[]; refresh(): Promise<RepoView[]> }

export function createAgentsRepoPlugin(options: AgentsRepoPluginOptions): AgentsRepoPlugin {
  const reader = new AgentsRepoReader(options.gh ?? ghProgram(["gh"], 30_000), options.now);
  let views: RepoView[] = [];
  let running: Promise<RepoView[]> | undefined;
  let queued: Promise<RepoView[]> | undefined;
  // A refresh asked while a read runs gets one more read after it, so a repo saved meanwhile or an act just done is
  // seen: the running read took the list of repos and the Issues before the ask. All such asks share that one read.
  const refresh = (): Promise<RepoView[]> => {
    if (running !== undefined) return (queued ??= running.then(() => { queued = undefined; return refresh(); }));
    running = (async () => {
      const { repos } = readAgentsRepos(options.home);
      reader.keepOnly(repos);
      const next: RepoView[] = [];
      for (const r of repos) next.push(await reader.read(r));
      views = next;
      try {
        options.onRead?.(next);
      } catch {
        // silent: a fault in the callback never fails the read
      }
      return next;
    })().finally(() => (running = undefined));
    return running;
  };
  return {
    manifest: MANIFEST,
    view: () => views,
    refresh,
    activate(ctx: PluginContext) {
      const timer = setInterval(() => void refresh(), Math.max(1000, options.everyMs ?? 300_000));
      timer.unref();
      ctx.onDispose(() => clearInterval(timer));
      void refresh();
    },
  };
}
