// Idle memory of the core, as a number anyone can regenerate (issue #67).
// Why: the phase-1 goal was "idle core under 80 MB"; on 13/12/2026 the board raised it to 200 MB (500 MB on 18/12/2026) and asked for
// a measurement a script can repeat, so the figure in the roadmap is not a guess (AGENTS.md rule 11).
// It starts the same server as `zenarch demo` (demo data in a temp folder, writer on), waits, and prints the
// resident set size (RSS) of this one process, which holds the server, the stream and the adapters.
// --real measures the real data folder instead (both adapters on, like `npm run serve`); it only reads it.
// Usage: node scripts/measure-memory.ts [--seconds <n>] [--real]
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { zenarchHome } from "../src/core/paths.ts";
import { seedDemoHome, startDemoWriter } from "../src/demo/writer.ts";
import { serve } from "../src/server/serve.ts";

const GOAL_MB = 500;
const USAGE = "Usage: node scripts/measure-memory.ts [--seconds <n>] [--real]";

let seconds = 10;
let real = false;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--seconds" && args[i + 1] !== undefined) seconds = Number(args[++i]);
  else if (args[i] === "--real") real = true;
  else {
    console.error(USAGE);
    process.exit(2);
  }
}
if (!(seconds >= 0 && Number.isFinite(seconds))) {
  console.error(USAGE);
  process.exit(2);
}

const base = real ? undefined : mkdtempSync(path.join(tmpdir(), "zen-mem-"));
let writer: { stop(): void } | undefined;
let running: Awaited<ReturnType<typeof serve>> | undefined;
let rssMb = Number.NaN;
try {
  if (base === undefined) {
    running = await serve({ home: zenarchHome(), port: 0 });
  } else {
    const home = path.join(base, "home");
    const projectsDir = path.join(base, "projects");
    mkdirSync(projectsDir);
    seedDemoHome(home, new Date());
    running = await serve({ home, port: 0, paperclip: false, projectsDir });
    writer = startDemoWriter(home);
  }
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  const m = process.memoryUsage();
  rssMb = m.rss / 1048576;
  console.log(`idle RSS after ${seconds} s: ${rssMb.toFixed(1)} MB, heap used ${(m.heapUsed / 1048576).toFixed(1)} MB (goal: under ${GOAL_MB} MB)`);
} finally {
  writer?.stop();
  await running?.stop();
  if (base !== undefined) rmSync(base, { recursive: true, force: true });
}
process.exit(rssMb < GOAL_MB ? 0 : 1);
