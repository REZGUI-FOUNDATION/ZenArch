// The facts the assistant is told (P6-130): counts from the situation report and the task list, never a name,
// a path or a message. A failed read gives no facts at all, and the chat goes on without them.
import { readFileSync } from "node:fs";
import type { Facts } from "../core/assistant-skill.ts";
import { readSettings } from "../core/local-model.ts";
import { readTasks } from "../core/tasks.ts";
import { currentSitrep } from "./source.ts";

let version: string | undefined;

/** The version in package.json, read once. */
export function zenarchVersion(): string {
  version ??= (JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string }).version;
  return version;
}

export function assistantFacts(home: string, model: string): Facts | undefined {
  try {
    const settings = readSettings(home);
    const gateway = settings.gateways.find((g) => g.id === settings.active)?.name;
    const report = currentSitrep(home);
    const live = report.sessions.filter((s) => !s.ended);
    return {
      version: zenarchVersion(),
      ...(gateway === undefined ? {} : { gateway }),
      model,
      sessionsWorking: live.filter((s) => s.state === "working").length,
      waiting: report.needsYou.length,
      stuck: live.filter((s) => s.state === "stuck").length,
      openTasks: readTasks(home).tasks.filter((t) => !t.archived && t.status !== "done" && t.status !== "cancelled").length,
    };
  } catch { // silent: facts are optional; the prompt goes without them rather than failing the chat
    return undefined;
  }
}
