// zenarch run: record an auto run (P1-089), the real signal behind the blue glow of the map. An unattended
// runner (the night run that takes tasks with `node scripts/tasks.mjs next`, a scheduled session) calls
// `run start` before it works and `run end` when it stops. Both go through the event bus, the audit log and
// the journal (core/signals.ts). It writes only these records; it never starts or stops an agent.
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { activeAutoRuns, AUTORUN_DEFAULT_MINUTES, AUTORUN_END, AUTORUN_MAX_MINUTES, AUTORUN_START } from "../core/autorun.ts";
import type { AutoRunStart } from "../core/autorun.ts";
import { zenarchHome } from "../core/paths.ts";
import { recordSignal } from "../core/signals.ts";
import { recordsSince } from "../server/source.ts";
import type { Io } from "./main.ts";

const USAGE = [
  "Usage: zenarch run start [--by <name>] [--task <id>] [--minutes <n>] [--home <dir>]",
  "       zenarch run end [<run id>] [--home <dir>]   (no id: end every active run)",
].join("\n");

/** Who writes these records in the audit log (entity model: the source of a command). */
const ACTOR = "automation";

export async function runRun(args: string[], io: Io, now: () => Date = () => new Date()): Promise<number> {
  const [verb, ...rest] = args;
  const flags = new Map<string, string>();
  const plain: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!;
    if (a.startsWith("--") && rest[i + 1] !== undefined) flags.set(a, rest[++i]!);
    else plain.push(a);
  }
  const known = verb === "start" ? ["--by", "--task", "--minutes", "--home"] : ["--home"];
  if ((verb !== "start" && verb !== "end") || [...flags.keys()].some((k) => !known.includes(k)) || plain.length > (verb === "end" ? 1 : 0)) {
    io.err(USAGE);
    return 2;
  }
  const home = flags.has("--home") ? path.resolve(flags.get("--home")!) : zenarchHome();
  if (!existsSync(home)) {
    io.err(`No ZenArch data yet at ${home}. Run "zenarch setup" first.`);
    return 1;
  }
  const at = now();
  try {
    if (verb === "start") {
      const minutes = Number(flags.get("--minutes") ?? AUTORUN_DEFAULT_MINUTES);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > AUTORUN_MAX_MINUTES) {
        io.err(`--minutes must be a whole number from 1 to ${AUTORUN_MAX_MINUTES}.`);
        return 2;
      }
      const payload: AutoRunStart = { run: randomUUID(), by: flags.get("--by") ?? "auto-run", until: new Date(at.getTime() + minutes * 60_000).toISOString() };
      const task = flags.get("--task");
      if (task !== undefined) payload.task = task;
      await recordSignal(home, AUTORUN_START, payload, { actor: ACTOR, target: payload.task ?? payload.by }, at);
      io.out(payload.run);
      return 0;
    }
    const active = activeAutoRuns(recordsSince(home, new Date(at.getTime() - AUTORUN_MAX_MINUTES * 60_000), at), at);
    const ids = plain.length === 1 ? plain : active.map((r) => r.run);
    if (plain.length === 1 && !active.some((r) => r.run === plain[0])) {
      io.err(`No active auto run with id ${plain[0]}.`);
      return 1;
    }
    for (const run of ids) await recordSignal(home, AUTORUN_END, { run }, { actor: ACTOR, target: run }, at);
    io.out(`Ended ${ids.length} auto ${ids.length === 1 ? "run" : "runs"}.`);
    return 0;
  } catch (error) {
    io.err(`Could not record the auto run: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}
