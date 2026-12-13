// Wire the read-only picture together (part 1.8, #61): the adapters write to the journal,
// the server reads it. Used by `npm run serve`.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClaudeCodePlugin } from "../adapters/claude-code/plugin.ts";
import { createPaperclipPlugin } from "../adapters/paperclip/plugin.ts";
import { EventBus } from "../core/events.ts";
import { Registry } from "../core/registry.ts";
import { startServer } from "./http.ts";
import type { RunningServer } from "./http.ts";
import { activityRoute } from "./activity-route.ts";
import { assistantRoute } from "./assistant-route.ts";
import { auditRoute } from "./audit-route.ts";
import { chatRoute } from "./chat-route.ts";
import { reportRoute } from "./report-route.ts";
import { createStream } from "./sse.ts";
import { staticRoute } from "./static.ts";

/** The UI build folder (part 1.9 fills it); missing is fine. */
export const UI_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../ui/dist");

export interface ServeOptions {
  home: string;
  port?: number;
  /** Read agent companies from the local orchestrator (default true). */
  paperclip?: boolean;
  /** Claude Code projects folder (default: the real one). */
  projectsDir?: string;
  uiDir?: string;
}

export interface Serving {
  server: RunningServer;
  stop(): Promise<void>;
}

export async function serve(options: ServeOptions): Promise<Serving> {
  const registry = new Registry(new EventBus());
  const claude = options.projectsDir === undefined ? { home: options.home } : { home: options.home, projectsDir: options.projectsDir };
  registry.register(createClaudeCodePlugin(claude));
  await registry.enable("claude-code");
  if (options.paperclip !== false) {
    registry.register(createPaperclipPlugin({ home: options.home }));
    await registry.enable("paperclip");
  }
  const stream = createStream(options.home);
  const port = options.port;
  const server = await startServer({
    home: options.home,
    ...(port === undefined ? {} : { port }),
    routes: [stream.route, chatRoute(options.home), assistantRoute(options.home), auditRoute(options.home), activityRoute(options.home), reportRoute(options.home), staticRoute(options.uiDir ?? UI_DIR)],
  });
  return {
    server,
    async stop() {
      stream.close();
      await server.close();
      for (const name of ["paperclip", "claude-code"]) if (registry.state(name) === "enabled") await registry.disable(name);
    },
  };
}
