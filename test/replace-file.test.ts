// P6-108: a rename that Windows refuses for a moment is tried again for a short time, then fails as before.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Worker } from "node:worker_threads";

import { readDoc, writeDoc } from "../src/core/control.ts";
import { REPLACE_WAIT_MS, replaceFile } from "../src/sensors/replace-file.mjs";

const busy = (code: string, times: number) => {
  const seen = { calls: 0 };
  const rename = () => { if (++seen.calls <= times) throw Object.assign(new Error(code), { code }); };
  return { seen, rename };
};

test("a busy file on Windows is tried again and then replaced", () => {
  for (const code of ["EPERM", "EACCES", "EBUSY"]) {
    const { seen, rename } = busy(code, 3);
    replaceFile("a", "b", { rename, platform: "win32" });
    assert.equal(seen.calls, 4, code);
  }
});

test("it gives up within the limit, and never retries another error or another system", () => {
  const stuck = busy("EPERM", Infinity);
  const start = Date.now();
  assert.throws(() => replaceFile("a", "b", { rename: stuck.rename, platform: "win32" }), { code: "EPERM" });
  assert.ok(stuck.seen.calls > 1 && Date.now() - start < REPLACE_WAIT_MS + 1000, "the wait is bounded");
  const missing = busy("ENOENT", 1);
  assert.throws(() => replaceFile("a", "b", { rename: missing.rename, platform: "win32" }), { code: "ENOENT" });
  const linux = busy("EPERM", 1);
  assert.throws(() => replaceFile("a", "b", { rename: linux.rename, platform: "linux" }), { code: "EPERM" });
  assert.equal(missing.seen.calls + linux.seen.calls, 2);
});

test("a control document is written while another thread reads it in a loop", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-replace-"));
  writeDoc(home, "sample", { v: 0 });
  const file = path.join(home, "control", "sample.json");
  const reader = new Worker(
    "const { readFileSync } = require('node:fs'); const { workerData, parentPort } = require('node:worker_threads'); parentPort.postMessage('on'); for (;;) { try { JSON.parse(readFileSync(workerData, 'utf8')); } catch {} const t = performance.now() + 1; while (performance.now() < t); }",
    { eval: true, workerData: file },
  );
  try {
    await new Promise((resolve) => reader.once("message", resolve));
    for (let v = 1; v <= 100; v++) writeDoc(home, "sample", { v });
    assert.deepEqual(readDoc(home, "sample"), { v: 100 });
  } finally {
    await reader.terminate();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a real file is replaced", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zen-replace-"));
  const [a, b] = [path.join(dir, "a"), path.join(dir, "b")];
  writeFileSync(a, "new");
  writeFileSync(b, "old");
  replaceFile(a, b);
  assert.equal(readFileSync(b, "utf8"), "new");
  rmSync(dir, { recursive: true, force: true });
});
