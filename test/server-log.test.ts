// The background server's log holds the start address with its token, so only its owner may read it.
import assert from "node:assert/strict";
import { closeSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { logFile, openLog } from "../src/cli/server-log.ts";

test("the server log is owner-only, also when an older version made it wider", { skip: process.platform === "win32" }, () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-log-"));
  try {
    closeSync(openLog(home));
    assert.equal(statSync(logFile(home)).mode & 0o777, 0o600);
    rmSync(path.join(home, "logs"), { recursive: true });
    mkdirSync(path.join(home, "logs"));
    writeFileSync(logFile(home), "old\n", { mode: 0o644 });
    closeSync(openLog(home));
    assert.equal(statSync(logFile(home)).mode & 0o777, 0o600);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
