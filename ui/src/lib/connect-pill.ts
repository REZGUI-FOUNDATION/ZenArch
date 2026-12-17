// The words of the status pill of the top bar (P6-134). Pure.
import type { Dot } from "./connect-screen.ts";
import type { Assistant } from "./prefs.ts";

export interface PillInput { assistant: Assistant | undefined; /** The local model is switched on. */ enabled: boolean; /** The active gateway's name. */ name: string }

export function pillOf(i: PillInput): { key: "cs.pill.on" | "cs.pill.none"; name: string; dot: Dot } {
  if (i.assistant === "claude-channels") return { key: "cs.pill.on", name: "Claude", dot: "ready" };
  if (i.assistant === "local" && i.enabled && i.name !== "") return { key: "cs.pill.on", name: i.name, dot: "ready" };
  return { key: "cs.pill.none", name: "", dot: "off" };
}
