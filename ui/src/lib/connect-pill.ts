// The words of the status pill of the top bar (P6-134). Pure.
import type { Dot } from "./connect-screen.ts";
import { watchDot } from "./gateway-view.ts";
import type { WatchState } from "./gateway-view.ts";
import type { Assistant } from "./prefs.ts";

export interface PillInput { assistant: Assistant | undefined; /** The local model is switched on. */ enabled: boolean; /** The active gateway's name. */ name: string; /** The live watch of the gateway (P6-132). */ watch?: WatchState | null | undefined; /** Claude only: a chat proved it answers (false: none yet; undefined: not read yet, treated as on). */ claudeReady?: boolean | undefined }

export function pillOf(i: PillInput): { key: "cs.pill.on" | "cs.pill.wait" | "cs.pill.none" | "cs.pill.down" | "cs.pill.key"; name: string; dot: Dot } {
  if (i.assistant === "claude-channels") return i.claudeReady === false ? { key: "cs.pill.wait", name: "Claude", dot: "key" } : { key: "cs.pill.on", name: "Claude", dot: "ready" };
  if (i.assistant === "local" && i.enabled && i.name !== "") {
    const d = watchDot(i.watch);
    return { key: d === "bad" ? "cs.pill.down" : d === "key" ? "cs.pill.key" : "cs.pill.on", name: i.name, dot: d };
  }
  return { key: "cs.pill.none", name: "", dot: "off" };
}
