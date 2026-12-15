// Measure leads (P3-009, P3-065): once a second, the memory and CPU of the ZenArch server and of each
// interactive agent session process, so the board can pick the default lead cap on a real laptop (P3-066).
// It reads the process list only (ps, or Get-Process on Windows), never a screen, and spends no tokens.
// Usage: node scripts/measure-leads.mjs [--seconds 60] [--session-name claude]
// At the end it prints the peaks and the free memory seen at the worst moment.
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MB = 1024 * 1024;

/** Rows from `ps -eo pid=,rss=,pcpu=,args=` (rss in KiB). Pure. */
export function parsePs(text) {
  const rows = [];
  for (const line of text.split("\n")) {
    const m = /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(.+)$/.exec(line);
    if (m) rows.push({ pid: Number(m[1]), rssMB: Number(m[2]) / 1024, cpu: Number(m[3]), args: m[4].trim() });
  }
  return rows;
}

/** Rows from Get-Process as CSV: "Id","WorkingSet64","CPU","Path" (CPU is seconds, not a percent). Pure. */
export function parseWinCsv(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/).slice(1)) {
    const cells = line.split('","').map((c) => c.replace(/^"|"$/g, ""));
    if (cells.length < 4 || !/^\d+$/.test(cells[0])) continue;
    rows.push({ pid: Number(cells[0]), rssMB: Number(cells[1]) / MB, cpu: Number(cells[2]) || 0, args: cells[3] });
  }
  return rows;
}

/** Split rows into the ZenArch server and the interactive sessions. `name` is the session program's name. Pure. */
export function classify(rows, name = "claude") {
  // A word is a session program when its last path part, without .exe or .cmd, is the name. No regular
  // expression is built from the name, so any --session-name is safe.
  const want = name.toLowerCase();
  const base = (word) => word.split(/[\\/]/).pop().replace(/\.(exe|cmd)$/i, "").toLowerCase();
  const words = (args) => args.split(/\s+/).filter((w) => w !== "");
  const zenarch = rows.filter((r) => /zenarch/i.test(r.args) && /\b(serve|demo)\b/.test(r.args) && !/measure-leads/.test(r.args));
  const sessions = rows.filter((r) => {
    const ws = words(r.args);
    return ws.length > 0 && (base(ws[0]) === want || ws.some((w) => /[\\/]/.test(w) && base(w) === want));
  });
  return { zenarch, sessions };
}

function sample() {
  if (process.platform === "win32") {
    const cmd = "Get-Process | Select-Object Id,WorkingSet64,CPU,Path | ConvertTo-Csv -NoTypeInformation";
    return parseWinCsv(execFileSync("powershell", ["-NoProfile", "-Command", cmd], { encoding: "utf8" }));
  }
  return parsePs(execFileSync("ps", ["-eo", "pid=,rss=,pcpu=,args="], { encoding: "utf8" }));
}

const sum = (rows) => rows.reduce((a, r) => a + r.rssMB, 0);

function main() {
  const args = process.argv.slice(2);
  const opt = (flag, fallback) => (args.includes(flag) ? args[args.indexOf(flag) + 1] ?? fallback : fallback);
  const seconds = Math.max(1, Number(opt("--seconds", "60")) || 60);
  const name = opt("--session-name", "claude");
  const cpuWord = process.platform === "win32" ? "cpu s" : "cpu %";
  console.log(`time      zenarch MB  ${cpuWord}  sessions  sessions MB  free MB   (${os.cpus().length} CPUs, ${Math.round(os.totalmem() / MB)} MB total)`);
  let peak = { total: 0, sessions: 0, free: os.totalmem() / MB, count: 0 };
  let n = 0;
  const tick = () => {
    const { zenarch, sessions } = classify(sample(), name);
    const z = sum(zenarch);
    const s = sum(sessions);
    const free = os.freemem() / MB;
    const cpu = [...zenarch, ...sessions].reduce((a, r) => a + r.cpu, 0);
    if (z + s > peak.total) peak = { total: z + s, sessions: s, free, count: sessions.length };
    console.log(`${new Date().toTimeString().slice(0, 8)}  ${z.toFixed(0).padStart(10)}  ${cpu.toFixed(1).padStart(5)}  ${String(sessions.length).padStart(8)}  ${s.toFixed(0).padStart(11)}  ${free.toFixed(0).padStart(7)}`);
    if (++n >= seconds) {
      clearInterval(timer);
      console.log(`peak: ${peak.total.toFixed(0)} MB for ZenArch and ${peak.count} sessions (${peak.sessions.toFixed(0)} MB in sessions); free then: ${peak.free.toFixed(0)} MB`);
    }
  };
  const timer = setInterval(tick, 1000);
  tick();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
