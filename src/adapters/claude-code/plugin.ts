// The Claude Code adapter plugin: watches session transcripts and writes one pointer record per new line to the journal.
// A record never holds transcript text: only session, project, file, offset, bytes and the optional kind, at, unparsed
// (see watcher.ts for the docs relied on: https://code.claude.com/docs/en/sessions and /claude-directory).
// Records: "claude-code.entry" (data = the Entry) and "claude-code.error" (data = { message }).
// Disabling the plugin stops the watcher and saves its cursors, so enabling it again does not replay old lines.
// Permissions are declared only (enforcement comes later, roadmap rule 11). It reads no credentials, runs nothing, uses no network.

import { Journal } from "../../core/journal.ts";
import type { Plugin, PluginContext } from "../../core/registry.ts";
import type { LiveParts } from "../../core/repair/live.ts";
import { SessionWatcher } from "./watcher.ts";

export const MANIFEST = {
  name: "claude-code",
  version: "0.1.0",
  kind: "adapter-harness",
  certification: { level: "compatible" }, // set by what `node scripts/adapter-kit.mjs` shows (P6-154)
  sensitivity: "S2",
  permissions: {
    fs: [
      "<claude config dir>/projects (read)",
      "<zenarch home>/events (append)",
      "<zenarch home>/adapters/claude-code (write)",
    ],
    net: [],
    exec: [],
    actions: [],
  },
} as const;

export interface ClaudeCodePluginOptions {
  /** ZenArch data home. */
  home: string;
  /** Default: the Claude Code projects folder. */
  projectsDir?: string;
  pollMs?: number;
  forcePoll?: boolean;
  /** Told when an agent wrote a line, so a check can see that the sensors went silent (P6-095). */
  live?: LiveParts;
}

const SOURCE = "claude-code";

/** Build the plugin. Options given to enable() may override pollMs and forcePoll when they have the right type. */
export function createClaudeCodePlugin(options: ClaudeCodePluginOptions): Plugin {
  return {
    manifest: MANIFEST,
    activate(ctx: PluginContext) {
      const journal = new Journal(options.home);
      const fromCtx = ctx.options["pollMs"];
      // A zero, negative or endless interval would spin or never poll: only a finite number of at least 10 ms counts.
      const pollMs = typeof fromCtx === "number" && Number.isFinite(fromCtx) && fromCtx >= 10 ? fromCtx : options.pollMs;
      const forcePoll = typeof ctx.options["forcePoll"] === "boolean" ? ctx.options["forcePoll"] : options.forcePoll;
      const record = (type: string, data: unknown): void => {
        journal.append(type, data, { source: SOURCE });
      };
      const watcher = new SessionWatcher({
        home: options.home,
        ...(options.projectsDir !== undefined && { projectsDir: options.projectsDir }),
        ...(pollMs !== undefined && { pollMs }),
        ...(forcePoll !== undefined && { forcePoll }),
        onEntries: (entries) => {
          for (const entry of entries) {
            record("claude-code.entry", entry);
            options.live?.sawAgent(entry.at);
          }
        },
        onError: (error) => {
          try {
            record("claude-code.error", { message: error instanceof Error ? error.message : String(error) });
          } catch {
            // silent: the journal itself failed: nothing more can be done here
          }
        },
      });
      ctx.onDispose(() => watcher.stop());
      watcher.start();
    },
  };
}
