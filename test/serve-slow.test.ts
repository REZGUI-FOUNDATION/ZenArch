import assert from "node:assert/strict";
import { test } from "node:test";

import { slowRunning } from "../src/cli/serve.ts";

const info = { pid: 4242, port: 3700, token: "t".repeat(40) };

test("a living ZenArch that holds its port but answers slowly is opened, not doubled", async () => {
  assert.deepEqual(await slowRunning(info, () => true, async () => false), { port: 3700, token: info.token });
});

test("no server file, a dead process or a free port means no ZenArch is running", async () => {
  assert.equal(await slowRunning(undefined, () => true, async () => false), undefined);
  assert.equal(await slowRunning(info, () => false, async () => false), undefined);
  assert.equal(await slowRunning(info, () => true, async () => true), undefined);
});

test("this process's own entry never counts", async () => {
  assert.equal(await slowRunning({ ...info, pid: process.pid }, () => true, async () => false), undefined);
});
