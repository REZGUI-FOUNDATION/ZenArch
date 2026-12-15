// Hook speed check: runs the observer hook (or the policy hook with `policy`) 20 times on a sample payload
// in a temp home and prints the median and p95 in milliseconds. Exits 1 when the median is 150 ms or more.
// Machine-dependent, so it is run by hand and is not part of CI.
// Usage: node scripts/bench-hook.mjs [policy]

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RUNS = 20;
const LIMIT_MS = 150;
const policy = process.argv[2] === "policy";
const hook = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "sensors", policy ? "policy.mjs" : "observe.mjs");
const home = mkdtempSync(path.join(tmpdir(), "zenarch-bench-"));
const payload = policy
  ? JSON.stringify({ session_id: "bench", cwd: "/work", hook_event_name: "PreToolUse", permission_mode: "default", tool_name: "Bash", tool_input: { command: "git status && npm test | tee out.log" } })
  : JSON.stringify({
  session_id: "bench",
  transcript_path: "/tmp/t.jsonl",
  cwd: "/work",
  hook_event_name: "PostToolUse",
  tool_name: "Bash",
  tool_input: { command: "npm test" },
  tool_response: { stdout: "ok ".repeat(200) },
});

const times = [];
try {
  for (let i = 0; i < RUNS; i++) {
    const start = process.hrtime.bigint();
    spawnSync(process.execPath, [hook], { input: payload, env: { ...process.env, ZENARCH_HOME: home } });
    times.push(Number(process.hrtime.bigint() - start) / 1e6);
  }
} finally {
  rmSync(home, { recursive: true, force: true });
}
times.sort((a, b) => a - b);
const median = (times[RUNS / 2 - 1] + times[RUNS / 2]) / 2;
const p95 = times[Math.ceil(RUNS * 0.95) - 1];
console.log(`${policy ? "policy " : ""}hook runs=${RUNS} median=${median.toFixed(0)} ms p95=${p95.toFixed(0)} ms node=${process.version}`);
if (median >= LIMIT_MS) {
  console.error(`median is not under ${LIMIT_MS} ms`);
  process.exit(1);
}
