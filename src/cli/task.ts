// zenarch task (P3-041): add, move and list ZenArch's own tasks from the command line. add and move are
// callers of requestAction (core/request-action.ts): the envelope, the event bus, the policy engine and the
// audit log, like every other action. An agent can run this command from its own shell, so the source is
// always `agent` (board answer Q6 of phase 3), with the id "cli": an autonomy rule for the agent "cli" and the
// kind call-mcp-tool lets it run; otherwise the policy engine asks and nothing is written.
import { existsSync } from "node:fs";
import path from "node:path";
import { zenarchHome } from "../core/paths.ts";
import { requestAction } from "../core/request-action.ts";
import { readTasks, type Task } from "../core/tasks.ts";
import type { Io } from "./main.ts";

/** The source of every write from the command line (board answer Q6: `agent`). */
export const CLI_SOURCE = { kind: "agent", id: "cli" } as const;

const USAGE = [
  "Usage: zenarch task add <title> [--goal <text>] [--project <folder>] [--ready] [--home <dir>]",
  "       zenarch task move <task id> <status> [--home <dir>]",
  "       zenarch task list [--all] [--json] [--home <dir>]",
].join("\n");

const VALUE_FLAGS = ["--goal", "--project", "--home"];
const BOOL_FLAGS = ["--ready", "--all", "--json"];
const ALLOWED: Record<string, string[]> = { add: ["--goal", "--project", "--home", "--ready"], move: ["--home"], list: ["--home", "--all", "--json"] };
const ARITY: Record<string, number> = { add: 1, move: 2, list: 0 };

function parse(rest: string[]): { flags: Map<string, string | true>; plain: string[] } | undefined {
  const flags = new Map<string, string | true>();
  const plain: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!;
    if (VALUE_FLAGS.includes(a)) {
      if (rest[i + 1] === undefined) return undefined;
      flags.set(a, rest[++i]!);
    } else if (BOOL_FLAGS.includes(a)) flags.set(a, true);
    else if (a.startsWith("--")) return undefined;
    else plain.push(a);
  }
  return { flags, plain };
}

const line = (t: Task): string => `${t.id}  ${t.status.padEnd(9)} ${t.title}${t.project ? `  (${path.basename(t.project)})` : ""}`;

export async function runTask(args: string[], io: Io, now: () => Date = () => new Date()): Promise<number> {
  const [verb = "", ...rest] = args;
  const parsed = parse(rest);
  if (parsed === undefined || ALLOWED[verb] === undefined || [...parsed.flags.keys()].some((k) => !ALLOWED[verb]!.includes(k)) || parsed.plain.length !== ARITY[verb]) {
    io.err(USAGE);
    return 2;
  }
  const { flags, plain } = parsed;
  const home = typeof flags.get("--home") === "string" ? path.resolve(flags.get("--home") as string) : zenarchHome();
  if (!existsSync(home)) {
    io.err(`No ZenArch data yet at ${home}. Run "zenarch setup" first.`);
    return 1;
  }
  if (verb === "list") {
    const tasks = readTasks(home).tasks.filter((t) => flags.has("--all") || (!t.archived && t.status !== "done" && t.status !== "cancelled"));
    if (flags.has("--json")) io.out(JSON.stringify(tasks, null, 2));
    else io.out(tasks.length === 0 ? "No tasks." : tasks.map(line).join("\n"));
    return 0;
  }
  const envelope = verb === "add"
    ? { kind: "task.create", params: { title: plain[0], ...(typeof flags.get("--goal") === "string" ? { goal: flags.get("--goal") } : {}), ...(typeof flags.get("--project") === "string" ? { project: flags.get("--project") } : {}), ...(flags.has("--ready") ? { status: "ready" } : {}) }, source: CLI_SOURCE }
    : { kind: "task.move", target: plain[0], params: { status: plain[1] }, source: CLI_SOURCE };
  const out = await requestAction(envelope, { home, now: now() });
  if (out.outcome === "done") {
    io.out(line(out.result as Task));
    return 0;
  }
  if (out.outcome === "asks") io.err(`ZenArch did not run it: the policy asks the human (${out.rule}). Allow the agent "cli" in the autonomy rules, or do it from the browser.`);
  else io.err(out.outcome === "failed" ? `Failed: ${out.why}` : /^Refused/.test(out.why) ? out.why : `Refused: ${out.why}`);
  return 1;
}
