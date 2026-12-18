// What one situation report costs on a busy day (P6-163, audit 1.1), as numbers anyone can regenerate (AGENTS.md rule 11).
// It fills a temporary home with one synthetic day file of about --mb megabytes (hook and entry records shaped like a real
// busy day), builds the report once, then `--rounds` times appends a few records and builds it again, as the live stream does.
// It prints the milliseconds of the first report, the median and the slowest of the later ones, and the CPU they used.
// Usage: node scripts/bench-sitrep.ts [--mb <n>] [--rounds <n>]
import { appendFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { utcDay } from "../src/core/journal.ts";
import { currentSitrep } from "../src/server/source.ts";

const arg = (name: string, fallback: number): number => {
  const at = process.argv.indexOf(name);
  const n = at > 0 ? Number(process.argv[at + 1]) : fallback;
  if (!Number.isFinite(n) || n <= 0) {
    console.error("Usage: node scripts/bench-sitrep.ts [--mb <n>] [--rounds <n>]");
    process.exit(2);
  }
  return n;
};
const mb = arg("--mb", 30);
const rounds = Math.round(arg("--rounds", 20));

const now = new Date();
const dayStart = Date.parse(`${utcDay(now)}T00:00:00.000Z`);
const from = Math.max(dayStart, now.getTime() - 23 * 3600_000);
let n = 0;
/** One record shaped like the observer hook's: a mix of entries, tool calls and their (long) results. */
function record(at: number): string {
  const i = n++;
  const session = `00000000-0000-4000-8000-${String(i % 30).padStart(12, "0")}`;
  const base = { session_id: session, cwd: "C:\\work\\project", transcript_path: `C:\\t\\${session}.jsonl`, permission_mode: "default" };
  const ts = new Date(at).toISOString();
  const kind = i % 20;
  if (kind < 9) return JSON.stringify({ v: 1, id: `e${i}`, ts, type: "claude-code.entry", source: "claude-code", data: { session_id: session, kind: "assistant", text: "x".repeat(250) } });
  if (kind < 13) return JSON.stringify({ v: 1, id: `e${i}`, ts, type: "hook.pre-tool-use", source: "claude-code", data: { ...base, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "y".repeat(900) } } });
  if (kind < 17) return JSON.stringify({ v: 1, id: `e${i}`, ts, type: "hook.post-tool-use", source: "claude-code", data: { ...base, hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "y".repeat(500) }, tool_response: { stdout: "z".repeat(2000) } } });
  const hooks = ["hook.user-prompt-submit", "hook.stop", "hook.subagent-stop"];
  return JSON.stringify({ v: 1, id: `e${i}`, ts, type: hooks[kind % 3], source: "claude-code", data: { ...base, hook_event_name: "Stop", prompt: "p".repeat(400) } });
}

const home = mkdtempSync(path.join(tmpdir(), "zenarch-bench-sitrep-"));
try {
  mkdirSync(path.join(home, "events"), { recursive: true });
  const file = path.join(home, "events", `${utcDay(now)}.jsonl`);
  const lines: string[] = [];
  let bytes = 0;
  const target = mb * 1_000_000;
  // Spread the records over the day so far, oldest first.
  const estimate = Math.ceil(target / 1100);
  while (bytes < target) {
    const line = record(from + Math.floor(((now.getTime() - 60_000 - from) * lines.length) / estimate));
    lines.push(line);
    bytes += line.length + 1;
  }
  appendFileSync(file, `${lines.join("\n")}\n`);
  const cpu0 = process.cpuUsage();
  const t0 = performance.now();
  currentSitrep(home, new Date(), true);
  const first = performance.now() - t0;
  const times: number[] = [];
  for (let r = 0; r < rounds; r++) {
    appendFileSync(file, `${[0, 1, 2, 3, 4].map(() => record(Date.now() - 1000)).join("\n")}\n`);
    const t = performance.now();
    currentSitrep(home, new Date(), true);
    times.push(performance.now() - t);
  }
  const cpu = process.cpuUsage(cpu0);
  times.sort((a, b) => a - b);
  const ms = (x: number): string => `${x.toFixed(0)} ms`;
  console.log(`day file: ${(bytes / 1e6).toFixed(1)} MB, ${lines.length} records`);
  console.log(`first report: ${ms(first)}`);
  console.log(`next ${rounds} reports (5 new records before each): median ${ms(times[Math.floor(times.length / 2)]!)}, slowest ${ms(times[times.length - 1]!)}`);
  console.log(`CPU for all ${rounds + 1} reports: ${ms((cpu.user + cpu.system) / 1000)}`);
} finally {
  rmSync(home, { recursive: true, force: true });
}
