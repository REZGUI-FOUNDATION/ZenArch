// node scripts/check-repairs.ts [folder or file] (P6-104): checks each shared repair of `repairs/` before a person reviews it.
// For each file: the schema and the secret scanner (`checkShared`), then the real repair engine in a temporary home.
// It causes the fault, sees that the repair asks and changes nothing before the yes, runs it, and lets ZenArch's own
// check look. Then once more with a check that keeps saying "broken", to see the rollback. Nothing outside the temporary
// folder is written, no network is used, and nothing from the file is ever run: it only names steps of the core.
import { appendFileSync, existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { AuditLog } from "../src/core/audit.ts";
import { writeDoc } from "../src/core/control.ts";
import { Health } from "../src/core/repair/check.ts";
import type { Check, CheckContext, Symptom } from "../src/core/repair/check.ts";
import { CHECKS, checkContext } from "../src/core/repair/checks.ts";
import { RepairEngine } from "../src/core/repair/engine.ts";
import { Pulse, SILENT_AFTER } from "../src/core/repair/live.ts";
import { checkShared, MAX_SHARED_BYTES, remedyOf } from "../src/core/repair/shared.ts";
import type { SharedRepair } from "../src/core/repair/shared.ts";
import { REMEDIES } from "../src/core/repair/remedies.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** Causes the fault and returns the part that has it, and the damaged file if there is one. */
type Cause = (ctx: CheckContext, r: SharedRepair) => { part: string; file?: string };

const CAUSES: Partial<Record<Symptom, Cause>> = {
  "index-unreadable": (ctx) => {
    const file = path.join(ctx.home, "index.db");
    writeFileSync(file, "this is not a database ".repeat(200));
    return { part: "index", file };
  },
  "document-damaged": (ctx, r) => {
    const name = r.steps.includes("document.own") ? "secrets-audited" : "quiet-hours";
    const doc = { v: 1, ids: ["a", "b"], from: "22:00", to: "07:00" };
    writeDoc(ctx.home, name, doc);
    const file = path.join(ctx.home, "control", `${name}.json`);
    writeFileSync(file, readFileSync(file, "utf8").slice(0, 20));
    return { part: `control:${name}`, file };
  },
  "audit-tail-damaged": (ctx) => {
    const at = ctx.now();
    new AuditLog(ctx.home).append({ actor: "human", action: "demo.step", target: "one" }, { at });
    const file = path.join(ctx.home, "audit", `${at.toISOString().slice(0, 10)}.jsonl`);
    appendFileSync(file, '{"v":1,"seq":2,"ts":"20');
    return { part: "audit", file };
  },
  "audit-clock-back": (ctx) => {
    const at = new Date(ctx.now().getTime() + 3_600_000);
    new AuditLog(ctx.home).append({ actor: "human", action: "demo.step", target: "one" }, { at });
    return { part: "audit", file: path.join(ctx.home, "audit", `${at.toISOString().slice(0, 10)}.jsonl`) };
  },
  "plugin-stopped": (ctx) => {
    let up = false;
    ctx.live.add("plugin:demo", { start: async () => void (up = true), finding: () => (up ? { state: "ok", evidence: {} } : { state: "broken", symptom: "plugin-stopped", evidence: {} }) });
    return { part: "plugin:demo" };
  },
  "adapter-silent": (ctx) => {
    const pulse: Pulse = new Pulse(async () => pulse.ok());
    pulse.ok();
    for (let i = 0; i < SILENT_AFTER; i++) pulse.fail();
    ctx.live.add("adapter:demo", pulse);
    return { part: "adapter:demo" };
  },
};
/** Steps that the core never takes back, and why that is right. After them the rollback may say so or find no file. */
const STAYS: Readonly<Record<string, "rollback-failed" | "rolled-back">> = { "audit.segment": "rollback-failed", "index.remove": "rolled-back" };

/** One home, one engine that knows this repair only. `stuck`: the check goes on seeing the fault. */
async function tryOut(r: SharedRepair, cause: Cause, stuck: boolean): Promise<string | undefined> {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-check-repair-"));
  try {
    const ctx = checkContext(home, { settingsFile: path.join(home, "no-settings.json"), freeBytes: async () => 1e12 });
    const { part, file } = cause(ctx, r);
    const before = file === undefined ? undefined : readFileSync(file);
    const first = (await CHECKS[r.part](ctx)).find((f) => f.part === part);
    if (first?.symptom !== r.symptom) return `the harness caused the fault, but the check does not say ${r.symptom}`;
    const same: Check = () => [first];
    const health = new Health(ctx, stuck ? { ...CHECKS, [r.part]: same } : CHECKS);
    const engine = new RepairEngine(ctx, health, { confirmMs: 0, remedies: [], shared: () => [remedyOf(r)] });
    const state = () => engine.state().find((p) => p.part === part);
    await engine.round([r.part]);
    if (state()?.repair !== "waiting") return "the repair does not fit the fault: its conditions say something else than the check saw";
    const unchanged = (): boolean => file === undefined || (existsSync(file) && readFileSync(file).equals(before!));
    if (!unchanged()) return "something changed before the human said yes";
    const result = await engine.answer(part, r.id, true, { kind: "human" });
    if (!stuck) {
      if (result !== "repaired") return `the repair ran and the check still sees the fault (${String(result)})`;
      const log = new AuditLog(home).verify();
      return log.ok || r.part === "audit" ? undefined : "the audit log is not whole after the repair";
    }
    const stays = r.steps.flatMap((s) => STAYS[s] ?? []);
    const wanted = stays.includes("rollback-failed") ? "rollback-failed" : "rolled-back";
    if (result !== wanted) return `the check failed on purpose and the result is ${String(result)} in place of ${wanted}`;
    return stays.includes("rolled-back") || unchanged() ? undefined : "the rollback did not put the file back as it was";
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

/** Every problem of one shared repair, in plain sentences; empty when it is sound. */
export async function checkRepair(text: string, at?: string, causes: Partial<Record<Symptom, Cause>> = CAUSES): Promise<string[]> {
  const { repair, problems } = checkShared(text, at);
  if (repair === undefined) return problems;
  if (REMEDIES.some((r) => r.id === repair.id)) return ["ZenArch has its own repair with this id"];
  const cause = causes[repair.symptom];
  if (cause === undefined) return [`this script cannot cause the fault ${repair.symptom} yet, so the repair cannot be checked: add its cause to scripts/check-repairs.ts first`];
  const out: string[] = [];
  for (const stuck of [false, true]) {
    try {
      const why = await tryOut(repair, cause, stuck);
      if (why !== undefined) out.push(why);
    } catch (e) {
      out.push(`the trial stopped: ${(e as Error).message.split("\n")[0]}`);
    }
  }
  return out;
}

/** Everything in `repairs/` must be a shared repair at its place; only README.md may stand beside them. */
function listed(dir: string): { at: string; file: string }[] {
  if (!existsSync(dir)) return [];
  return (readdirSync(dir, { recursive: true }) as string[]).map((n) => n.replaceAll("\\", "/")).sort().flatMap((at) => {
    const file = path.join(dir, at);
    return at === "README.md" || lstatSync(file).isDirectory() ? [] : [{ at, file }];
  });
}

export async function checkAll(target: string, say: (line: string) => void): Promise<number> {
  const one = existsSync(target) && lstatSync(target).isFile();
  const files = one ? [{ at: undefined, file: target }] : listed(target);
  let bad = 0;
  for (const { at, file } of files) {
    const st = lstatSync(file);
    const problems = !st.isFile() || st.size > 2 * MAX_SHARED_BYTES ? ["not a plain small file"] : await checkRepair(readFileSync(file, "utf8"), at);
    const name = (at ?? path.basename(file)).replace(/[^\w./-]/g, "?");
    say(problems.length === 0 ? `ok   ${name}: caused, repaired, checked, and rolled back when the check failed` : `BAD  ${name}`);
    for (const p of problems) say(`     - ${p}`);
    if (problems.length > 0) bad++;
  }
  say(files.length === 0 ? "No shared repair to check." : `${files.length} checked, ${bad} with problems.`);
  return bad === 0 ? 0 : 1;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await checkAll(path.resolve(process.argv[2] ?? path.join(ROOT, "repairs")), (line) => console.log(line));
}
