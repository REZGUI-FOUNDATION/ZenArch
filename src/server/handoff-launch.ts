// The hand-off of a task to a new session in a visible terminal (P3-003, P3-033; the default, board answer Q5).
// It is the server's handler of the action `task.handoff` with `to: "new"`, so it runs only after the bus, the
// policy engine and the audit log (request-action.ts). The existing launch flow opens an interactive Claude Code
// session (AGENTS.md rule 4) in the task's folder, which must be one the human opened from ZenArch. ZenArch picks
// the session id (`--session-id`), so the delegation names its lead before the session starts. The first message
// points to the saved brief: a command line cannot carry the brief's lines.
import { randomUUID } from "node:crypto";
import type { ActionEnvelope } from "../core/actions.ts";
import { endDelegation, isActiveLead, OneLevelError, startDelegation } from "../core/delegations.ts";
import { handoffLive, markHanded, openTask, saveBrief } from "../core/handoff.ts";
import type { HandoffResult } from "../core/handoff.ts";
import { folderExists, launchPlan, readFolders, writeScript } from "../core/launch.ts";
import { leadSlots } from "../core/limits.ts";
import type { Handler } from "../core/request-action.ts";
import type { LaunchDeps } from "./launch-route.ts";

export type HandoffDeps = Pick<LaunchDeps, "platform" | "detect" | "start" | "pluginReady">;

/** The first message of the new session: where its brief is. One line. */
export const firstPrompt = (task: string, file: string): string => `ZenArch hands you the task ${task}. Read its brief in ${file} and follow it.`;

async function handoffNew(home: string, action: ActionEnvelope, now: Date, deps: HandoffDeps): Promise<HandoffResult> {
  if (isActiveLead(home, action.source)) throw new OneLevelError();
  const task = openTask(home, action.target);
  const folder = task.project;
  if (folder === undefined || !readFolders(home).includes(folder) || !folderExists(folder)) throw new Error("the task needs a project folder you opened from ZenArch");
  if (leadSlots(home).free <= 0) throw new Error("the lead cap is reached: wait for a lead to finish, or raise the cap in Settings");
  const terminal = deps.detect();
  if (terminal === null) throw new Error("no terminal found");
  const session = randomUUID();
  const brief = saveBrief(home, task);
  const prompt = firstPrompt(task.id, brief.file);
  startDelegation(home, action.source, { task: task.id, lead: `session:${session}`, via: "launch" }, now);
  const plugin = deps.pluginReady(folder);
  try {
    const script = deps.platform === "win32" ? undefined : writeScript(home, folder, true, { session }, plugin, prompt);
    await deps.start(launchPlan(deps.platform, { wt: terminal === "wt", plugin, folder, home, prompt, choice: { session }, ...(script === undefined ? {} : { script }), terminal }));
  } catch {
    endDelegation(home, action.source, task.id, "gone", now);
    throw new Error("the terminal could not be started");
  }
  markHanded(home, action, task, `session:${session}`, now);
  return { task: task.id, via: "launch", session, brief: brief.file };
}

/** The `task.handoff` handler the server passes to requestAction: a new session here, a live one in the core. */
export function handoffHandlerWithLaunch(deps: HandoffDeps): Handler {
  return (home, action, now) => (action.params["to"] === "new" ? handoffNew(home, action, now, deps) : handoffLive(home, action, now));
}
