// Chaos test (task P4-056, milestone M4-H, design docs/design/P4-008-chaos.md): force-stopping ZenArch
// never stops an agent tool it launched. A fake ZenArch process starts a fake agent tool through the
// real launcher (startTerminal: detached, no stdio), then the test kills ZenArch the hard way
// (SIGKILL on POSIX; on Windows process.kill ends the process at once, like taskkill /F without /T).
// The fake tool must stay alive and keep writing its file. The test stops the tool itself at the end.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, it } from "node:test";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(check: () => boolean, ms = 10_000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end && !check()) await sleep(50);
  return check();
}
const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe("force-stopping ZenArch (P4-056, milestone M4-H)", () => {
  it("leaves a launched agent tool running", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "zen-force-stop-"));
    const ticks = path.join(dir, "ticks.txt");
    const tool = path.join(dir, "tool.mjs");
    // The fake agent tool: writes its pid, then one tick every 100 ms; ends on its own after 30 s.
    writeFileSync(tool, `import { appendFileSync, writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(ticks)}, process.pid + "\\n");
setInterval(() => appendFileSync(${JSON.stringify(ticks)}, "t\\n"), 100);
setTimeout(() => process.exit(0), 30000);
`);
    const zen = path.join(dir, "zen.mjs");
    const launcher = pathToFileURL(path.resolve("src/server/launch-route.ts")).href;
    writeFileSync(zen, `import { startTerminal } from ${JSON.stringify(launcher)};
await startTerminal({ cmd: process.execPath, args: [${JSON.stringify(tool)}], cwd: ${JSON.stringify(dir)} });
process.send("launched");
setInterval(() => {}, 1000);
`);
    const zenarch = fork(zen, [], { stdio: "ignore" });
    let toolPid = 0;
    try {
      await new Promise<void>((resolve, reject) => {
        zenarch.once("message", () => resolve());
        zenarch.once("exit", (code) => reject(new Error(`fake ZenArch exited early: ${code}`)));
      });
      assert.ok(await until(() => existsSync(ticks) && readFileSync(ticks, "utf8").split("\n").length > 3), "the tool runs");
      toolPid = Number(readFileSync(ticks, "utf8").split("\n")[0]);
      assert.ok(toolPid > 0);
      const gone = new Promise<void>((resolve) => zenarch.once("exit", () => resolve()));
      zenarch.kill("SIGKILL");
      await gone;
      const before = readFileSync(ticks, "utf8").length;
      assert.ok(await until(() => readFileSync(ticks, "utf8").length > before + 6, 5_000), "the tool still writes after ZenArch was killed");
      assert.equal(alive(toolPid), true);
    } finally {
      if (zenarch.exitCode === null && zenarch.signalCode === null) zenarch.kill("SIGKILL");
      if (toolPid > 0 && alive(toolPid)) process.kill(toolPid);
    }
  });
});
