// zenarch repair [--yes] [--json] (P6-133). Without --yes it only looks: the same checks as the Health page, and for
// each part that is not sound one line on the fault and one on what ZenArch would do. With --yes it runs the one
// repair engine, with its levels, its limits, its audit and its incident records. It never answers a question for the
// human: a repair that asks, or that is never allowed, is listed as "needs you".
// A running server holds the live parts in its memory, so the command asks it over its own door (the Health page
// routes, with the token of the data home). A server that is down is checked from the files only; a second engine
// never runs beside a running server.
import { codeLine } from "../core/problems.ts";
import { checkEnvelope } from "../core/actions.ts";
import { ensureHome, zenarchHome } from "../core/paths.ts";
import { Health } from "../core/repair/check.ts";
import type { Area, CheckContext, PartState } from "../core/repair/check.ts";
import { checkContext } from "../core/repair/checks.ts";
import { RepairEngine } from "../core/repair/engine.ts";
import type { PartView } from "../core/repair/engine.ts";
import type { Incident } from "../core/repair/incident.ts";
import { learnedRemedies } from "../core/repair/learned.ts";
import { inOrder } from "../core/repair/learning.ts";
import { decideRepair, levelOf, REPAIR_SOURCE } from "../core/repair/levels.ts";
import { scoreOf } from "../core/repair/lessons.ts";
import { diagnose } from "../core/repair/remedies.ts";
import type { Remedy } from "../core/repair/remedies.ts";
import { SharedRepairs } from "../core/repair/shared-load.ts";
import { BIND_HOST, TOKEN_HEADER } from "../server/guard.ts";
import { findRunning, type ServerInfo } from "../server/server-file.ts";
import type { Io } from "./main.ts";
import { DO, FAULT, refusedWhy } from "./repair-words.ts";

/** The parts that can be checked from files; the others live in the memory of the server. */
const FILE_AREAS: readonly Area[] = ["disk", "audit", "control", "index", "sensors"];
const USAGE = "Usage: zenarch repair [--yes] [--json]";
const ANSWER = "Answer on the Health page of the cockpit (zenarch opens it).";

export interface RepairDeps {
  find(home: string): Promise<ServerInfo | undefined>;
  fetch: typeof fetch;
  /** Overrides for the checks (a test gives its own settings file and disk). */
  context?: Partial<CheckContext>;
}

type Plan =
  | { kind: "alone" | "asks" | "never"; level: number; text: string; why?: string }
  | { kind: "tell" | "none"; text: string };
type Result = "repaired" | "needs-you" | "failed" | "told" | "unchanged";
interface Row { part: string; state: string; symptom: string | null; fault: string; plan: Plan; result?: Result; note?: string }
interface Seen { part: string; result: string; rule: string | null }
interface View { parts: PartView[]; incidents?: (Seen & { ts: string })[] }

const realDeps: RepairDeps = { find: (home) => findRunning(home), fetch };

/** What ZenArch would do about one part now: the first remedy in the engine's order, and the engine's own decision on it. */
function planFor(home: string, remedies: readonly Remedy[], p: PartState, waits: boolean): Plan {
  const r = inOrder(diagnose(p, remedies), scoreOf(home, new Date()))[0];
  if (r === undefined) return { kind: "none", text: "No known repair for this. The Health page can hand it to a lead session after your yes." };
  const text = DO[r.id] ?? `Run the repair "${r.id}".`;
  if (r.steps.length === 0) return { kind: "tell", text: "Nothing to run: ZenArch can only tell you about this." };
  const level = levelOf(r.steps);
  if (waits) return { kind: "asks", level, text, why: "it waits for your yes" };
  const envelope = checkEnvelope({ kind: "repair.run", target: p.part, params: { remedy: r.id, steps: r.steps, symptom: p.symptom, ...(r.origin === undefined ? {} : { origin: r.origin }) }, source: REPAIR_SOURCE });
  if ("error" in envelope) return { kind: "never", level, text, why: envelope.error };
  const d = decideRepair(home, envelope);
  return { kind: d.decision === "allow" ? "alone" : d.decision === "ask" ? "asks" : "never", level, text, why: d.why };
}

function describe(plan: Plan): string {
  if (!("level" in plan)) return plan.text;
  const how = plan.kind === "alone" ? "ZenArch does it alone" : plan.kind === "asks" ? "needs your yes" : "ZenArch does not do this";
  return `${plan.text} (level ${plan.level}: ${how})`;
}

/** The result of the run for each part that was not sound, from the state after it and the records written meanwhile. */
function judge(row: Row, after: readonly PartView[], seen: readonly Seen[]): Pick<Row, "result" | "note"> {
  const now = after.find((p) => p.part === row.part);
  if (now === undefined || now.state === "ok") return { result: "repaired" };
  if (now.waits !== undefined) return { result: "needs-you", note: "it asks for your yes" };
  const last = seen.filter((s) => s.part === row.part).at(-1);
  if (last?.result === "refused") return { result: "needs-you", note: `not run: ${refusedWhy(last.rule)}` };
  if (last?.result === "set-aside" || now.repair === "set-aside") return { result: "needs-you", note: "set aside after the tries it may make; use Try again on the Health page" };
  if (last?.result === "rolled-back" || last?.result === "rollback-failed") return { result: "failed", note: "the repair did not cure it and was put back" };
  if (last?.result === "told") return { result: "told" };
  return { result: "unchanged" };
}

function show(io: Io, rows: Row[], where: string): void {
  for (const r of rows) {
    io.out(`${r.part}: ${FAULT[r.symptom ?? ""] ?? r.symptom ?? r.state} (${r.state})`);
    if (r.result === undefined) io.out(`  Would: ${describe(r.plan)}`);
    else io.out(`  ${{ repaired: "Repaired.", "needs-you": "Needs you", failed: "Not repaired", told: "Nothing ZenArch can run", unchanged: "Not changed" }[r.result]}${r.note === undefined ? "" : `: ${r.note}`}${r.result === "needs-you" ? `. ${where}` : ""}`);
  }
}

/** The health view from the running server (GET, or the answer of the repair POST), or undefined when it does not give one. */
async function ask(deps: RepairDeps, info: ServerInfo, path: string, post: boolean): Promise<View | undefined> {
  const base = `http://${BIND_HOST}:${info.port}`;
  const headers: Record<string, string> = { [TOKEN_HEADER]: info.token, ...(post ? { "content-type": "application/json", origin: base } : {}) };
  try {
    const res = await deps.fetch(base + path, { method: post ? "POST" : "GET", headers, ...(post ? { body: JSON.stringify({ confirm: true }) } : {}), signal: AbortSignal.timeout(post ? 180_000 : 20_000) });
    if (!res.ok) return undefined;
    const body = (await res.json()) as { health?: View } & Partial<View>;
    const view = post ? body.health : (body as View);
    return Array.isArray(view?.parts) ? view : undefined;
  } catch {
    // silent: a server that does not answer is not asked again: the command checks the files and says the server is down
    return undefined;
  }
}

export async function runRepair(args: string[], io: Io, deps: RepairDeps = realDeps): Promise<number> {
  const yes = args.includes("--yes");
  const json = args.includes("--json");
  if (args.some((a) => a !== "--yes" && a !== "--json")) {
    io.err(USAGE);
    return 2;
  }
  const home = ensureHome(zenarchHome());
  const ctx = checkContext(home, deps.context);
  const health = new Health(ctx);
  const shared = new SharedRepairs(home);
  const engine = new RepairEngine(ctx, health, { shared: () => shared.remedies(), local: () => learnedRemedies(home) });
  const info = await deps.find(home);
  const started = new Date(Date.now() - 1000).toISOString();

  let before: readonly PartState[] = [];
  let after: readonly PartView[] = [];
  const seen: Seen[] = [];
  let source: "server" | "files" = "files";
  let note: string | undefined;
  const live = info === undefined ? undefined : await ask(deps, info, "/api/health", false);
  if (info !== undefined && yes && (live === undefined || live.parts.length === 0)) {
    io.err("The server runs, but did not give the Health page (still on its first check, safe mode or an older version). Nothing was repaired, because a second engine beside it would repair twice. Try again in a moment, or run: zenarch restart");
    io.err(codeLine("ZEN-REPAIR-05", "zenarch restart"));
    return 1;
  }
  if (live !== undefined && live.parts.length > 0) {
    source = "server";
    before = live.parts;
    after = before as PartView[];
  } else {
    if (info !== undefined) note = "The server runs but has not finished its first check; the parts were checked from files.";
    else note = "The server is down, so only the parts that live in files were checked. Start it with: zenarch restart";
    before = await health.run(FILE_AREAS);
  }
  const where = info !== undefined ? ANSWER : `${ANSWER} Start the server first: zenarch restart`;
  const unsound = before.filter((p) => p.state !== "ok");
  const rows: Row[] = unsound.map((p) => ({ part: p.part, state: p.state, symptom: p.symptom ?? null, fault: FAULT[p.symptom ?? ""] ?? "", plan: planFor(home, engine.remedies, p, (p as PartView).waits !== undefined) }));

  if (yes && unsound.length > 0) {
    if (source === "server") {
      const done = await ask(deps, info!, "/api/policy/repair/run", true);
      if (done === undefined) {
        io.err("The server did not run the repair. Nothing is known about the result; look at the Health page.");
        io.err(codeLine("ZEN-REPAIR-05", "zenarch restart"));
        return 1;
      }
      after = done.parts;
      for (const i of done.incidents ?? []) if (i.ts >= started) seen.push({ part: i.part, result: i.result, rule: i.rule });
    } else {
      engine.onRecord = (d: Incident) => void seen.push({ part: d.part, result: d.result, rule: d.rule });
      after = await engine.round(FILE_AREAS);
    }
    for (const r of rows) Object.assign(r, judge(r, after, seen));
  }

  const bad = rows.some((r) => (yes ? r.result !== "repaired" : true));
  if (json) {
    io.out(JSON.stringify({ server: source === "server" ? "running" : info === undefined ? "down" : "not-ready", yes, allWell: rows.length === 0, ...(note === undefined ? {} : { note }), parts: rows.map(({ fault: _f, ...r }) => r), needsYou: rows.filter((r) => r.result === "needs-you").map((r) => ({ part: r.part, why: r.note, where })) }, null, 2));
    return bad ? 1 : 0;
  }
  if (note !== undefined) io.out(note);
  if (rows.length === 0) io.out("All is well.");
  else show(io, rows, where);
  if (!yes && rows.length > 0) io.out("\nTo do what ZenArch may do alone: zenarch repair --yes");
  return bad ? 1 : 0;
}
