// What the guardian costs in memory (P6-093), as a number anyone can regenerate (AGENTS.md rule 11).
// It starts the real `zenarch serve --guardian` with demo data in a temp folder and a free port, waits, and prints
// the resident memory of the guardian and of the server. Both run the same program, and the system keeps its code once,
// so the private memory (what the guardian really adds) is printed too where the system tells it (Windows, Linux). Then it ends the server once, waits for the new one, and
// measures again: after a first failure the guardian has also loaded what writes the record.
// Usage: node scripts/measure-guardian.ts [--seconds <n>] [--bin <path of zenarch.js>]
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { stopGuardian } from "../src/core/guardian-lock.ts";
import { seedDemoHome } from "../src/demo/writer.ts";
import { findRunning, readTokenFile } from "../src/server/server-file.ts";

const GOAL_MB = 200;
const args = process.argv.slice(2);
const option = (name: string, fallback: string): string => (args.includes(name) ? (args[args.indexOf(name) + 1] ?? fallback) : fallback);
const seconds = Number(option("--seconds", "15"));
const bin = path.resolve(option("--bin", "src/cli/zenarch.ts"));

/** Resident and private memory of one process in MB, asked from the system. */
function memory(pid: number): { rss: number; own: number } {
  if (process.platform === "win32") {
    const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `$p = Get-Process -Id ${pid}; "$($p.WorkingSet64) $($p.PrivateMemorySize64)"`], { encoding: "utf8", windowsHide: true });
    const [rss = Number.NaN, own = Number.NaN] = out.trim().split(" ").map((n) => Number(n) / 1048576);
    return { rss, own };
  }
  const rss = Number(execFileSync("ps", ["-o", "rss=", "-p", String(pid)], { encoding: "utf8" }).trim()) / 1024;
  if (process.platform !== "linux") return { rss, own: Number.NaN };
  const own = [...readFileSync(`/proc/${pid}/smaps_rollup`, "utf8").matchAll(/^Private_\w+:\s+(\d+) kB$/gm)].reduce((sum, m) => sum + Number(m[1]), 0) / 1024;
  return { rss, own };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const base = mkdtempSync(path.join(tmpdir(), "zen-guard-mem-"));
const home = path.join(base, "home");
const user = path.join(base, "user"); // an empty user folder: the real one is never read
mkdirSync(user);
seedDemoHome(home, new Date());
const guardian = spawn(process.execPath, [bin, "serve", "--guardian", "--port", "0", "--no-paperclip"], { stdio: "ignore", windowsHide: true, env: { ...process.env, ZENARCH_HOME: home, HOME: user, USERPROFILE: user } });

async function server(not?: number): Promise<number> {
  for (let i = 0; i < 300; i++) {
    const info = await findRunning(home);
    if (info !== undefined && info.pid !== not) return info.pid;
    await sleep(200);
  }
  throw new Error("the server did not start");
}

let total = Number.NaN;
function report(label: string, pid: number): void {
  const [g, s] = [memory(guardian.pid!), memory(pid)];
  total = g.rss + s.rss;
  console.log(`${label}: guardian ${g.rss.toFixed(1)} MB (private ${g.own.toFixed(1)}), server ${s.rss.toFixed(1)} MB (private ${s.own.toFixed(1)}), together ${total.toFixed(1)} MB (goal: under ${GOAL_MB} MB)`);
}

let ok = true;
try {
  const first = await server();
  await sleep(seconds * 1000);
  report(`idle after ${seconds} s`, first);
  ok = total < GOAL_MB;
  process.kill(first, "SIGKILL");
  const next = await server(first);
  await sleep(seconds * 1000);
  report("after one restart", next);
  ok &&= total < GOAL_MB;
} finally {
  await stopGuardian(home, readTokenFile(home));
  guardian.kill("SIGKILL");
  rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(ok ? 0 : 1);
