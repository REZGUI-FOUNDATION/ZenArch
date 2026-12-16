// What the health checks cost (P6-095), as numbers anyone can regenerate (AGENTS.md rule 11).
// It fills a temporary home (a 20 MB audit day, 20 MB of journal and its index, 30 control documents), runs the
// first round and then `--rounds` more, and prints the time, the longest block of the event loop and the memory.
// Usage: node --expose-gc scripts/bench-checks.ts [--rounds <n>]
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { AuditLog } from "../src/core/audit.ts";
import { writeDoc } from "../src/core/control.ts";
import { EventIndex } from "../src/core/index-db.ts";
import { Journal, utcDay } from "../src/core/journal.ts";
import { AREAS, Health } from "../src/core/repair/check.ts";
import { checkContext } from "../src/core/repair/checks.ts";

const given = process.argv.indexOf("--rounds");
const rounds = given > 0 ? Number(process.argv[given + 1]) : 50;
if (!Number.isInteger(rounds) || rounds < 1) {
  console.error("Usage: node --expose-gc scripts/bench-checks.ts [--rounds <n>]");
  process.exit(2);
}
const gc = (globalThis as { gc?: () => void }).gc ?? (() => undefined);
const home = mkdtempSync(path.join(tmpdir(), "zenarch-bench-"));
try {
  const log = new AuditLog(home);
  log.append({ actor: "human", action: "bench.start" });
  const journal = new Journal(home);
  journal.append("bench.event", {});
  const day = utcDay(new Date());
  // A long day: filler lines before the one real entry.
  const today = path.join(home, "audit", `${day}.jsonl`);
  const entry = readFileSync(today, "utf8");
  writeFileSync(today, `${JSON.stringify({ filler: "x".repeat(1000) })}\n`.repeat(20_000) + entry);
  for (let i = 0; i < 20_000; i++) appendFileSync(path.join(home, "events", `${day}.jsonl`), `${JSON.stringify({ v: 1, id: `b${i}`, ts: new Date().toISOString(), type: "bench.event", data: { x: "x".repeat(900) } })}\n`);
  EventIndex.openAndRebuild(home, journal).index.close();
  for (let i = 0; i < 30; i++) writeDoc(home, `bench-${i}`, { v: 1, text: "x".repeat(5000) } as { v: number });

  const health = new Health(checkContext(home, { settingsFile: path.join(home, "settings.json") }));
  gc();
  const before = process.memoryUsage();
  const t0 = performance.now();
  await health.run();
  const first = performance.now() - t0;
  const delay = monitorEventLoopDelay({ resolution: 1 });
  delay.enable();
  const times: number[] = [];
  const cpu0 = process.cpuUsage();
  for (let i = 0; i < rounds; i++) {
    const t = performance.now();
    await health.run();
    times.push(performance.now() - t);
  }
  const cpu = process.cpuUsage(cpu0);
  delay.disable();
  gc();
  const after = process.memoryUsage();
  times.sort((a, b) => a - b);
  const mb = (n: number) => (n / 1048576).toFixed(1);
  console.log(`first round: ${first.toFixed(1)} ms`);
  console.log(`${rounds} rounds: median ${times[Math.floor(times.length / 2)]!.toFixed(1)} ms, slowest ${times.at(-1)!.toFixed(1)} ms, processor ${((cpu.user + cpu.system) / 1000 / rounds).toFixed(1)} ms each`);
  for (const area of AREAS) {
    const t = performance.now();
    for (let i = 0; i < 10; i++) await health.run([area]);
    console.log(`  ${area}: ${((performance.now() - t) / 10).toFixed(1)} ms`);
  }
  console.log(`longest block of the event loop: ${(delay.max / 1e6).toFixed(1)} ms`);
  console.log(`memory kept after all rounds: heap ${mb(after.heapUsed - before.heapUsed)} MB, resident ${mb(after.rss - before.rss)} MB`);
} finally {
  rmSync(home, { recursive: true, force: true });
}
