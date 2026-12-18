// `zenarch doctor`'s port check (board 18/12/2026): a port held by ZenArch itself is ok, not a warning. Never the live port:
// every server here is on a free port of its own, with a temporary home.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { answersAsZenarch, portCheck, portHolder, type HolderDeps } from "../src/cli/doctor.ts";
import { startServer } from "../src/server/http.ts";

test("a port held by ZenArch says ZenArch is running there", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-doctor-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [] });
  try {
    assert.equal(await answersAsZenarch(s.port), true);
    assert.deepEqual(await portCheck(s.port, home), { ok: true, name: "Port", detail: `ZenArch is running on ${s.port}` });
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a port held by another program is a warning; a free port is ok", async () => {
  const other = createServer((_req, res) => res.writeHead(401, { "content-type": "text/plain" }).end("go away\n"));
  await new Promise<void>((r) => other.listen(0, "127.0.0.1", r));
  const port = (other.address() as AddressInfo).port;
  try {
    assert.equal(await answersAsZenarch(port), false);
    const c = await portCheck(port, path.join(tmpdir(), "zen-doctor-none"));
    assert.equal(c.ok, false);
    assert.match(c.detail, /in use by another program/);
  } finally {
    await new Promise((r) => other.close(r));
  }
  const free: HolderDeps = { free: async () => true, isZen: async () => false, alive: () => false, server: () => undefined };
  assert.deepEqual(await portCheck(port, "unused", free), { ok: true, name: "Port", detail: `127.0.0.1:${port} is free` });
});

// Audit 2.4: a busy ZenArch answers in 2 to 7 s; doctor waited 1.5 s and called it another program.
test("a ZenArch that is alive in server.json but slow to answer is ZenArch, not another program", async () => {
  const asked: string[] = [];
  const deps = (over: Partial<HolderDeps>): HolderDeps => ({
    free: async () => false,
    isZen: async () => (asked.push("probe"), false),
    alive: (pid) => (asked.push(`alive ${pid}`), true),
    server: () => ({ pid: 4242, port: 3715 }),
    ...over,
  });
  assert.equal(await portHolder("h", 3715, deps({})), "zenarch-slow");
  assert.deepEqual(asked, ["alive 4242", "probe"], "server.json and the pid come before the probe");
  assert.deepEqual(await portCheck(3715, "h", deps({})), { ok: true, name: "Port", detail: "ZenArch is running on 3715 (slow to answer)" });
  assert.equal(await portHolder("h", 3715, deps({ isZen: async () => true })), "zenarch");
  assert.equal(await portHolder("h", 3715, deps({ alive: () => false })), "other", "a dead pid is not ZenArch");
  assert.equal(await portHolder("h", 3715, deps({ server: () => ({ pid: 4242, port: 3716 }) })), "other", "server.json names another port");
  assert.equal(await portHolder("h", 3715, deps({ server: () => undefined, isZen: async () => true })), "zenarch", "another data home's ZenArch still answers as ZenArch");
});

test("the probe waits up to 5 s, not 1.5 s", async () => {
  let waited = 0;
  const slow = (async (_u: string, init: { signal: AbortSignal }) => {
    const t0 = Date.now();
    await new Promise<void>((resolve) => init.signal.addEventListener("abort", () => resolve()));
    waited = Date.now() - t0;
    throw new Error("aborted");
  }) as unknown as typeof fetch;
  assert.equal(await answersAsZenarch(3715, slow, 300), false);
  assert.ok(waited >= 250, `waited ${waited} ms`);
  const { PROBE_MS } = await import("../src/cli/doctor.ts");
  assert.equal(PROBE_MS, 5000);
});

test("the start message names an older or slow ZenArch on 3700, not another program", async () => {
  const { busyLine } = await import("../src/cli/serve.ts");
  assert.match(busyLine("zenarch-slow", 3701), /held by ZenArch, which is slow to answer, so this one uses 3701/);
  assert.match(busyLine("zenarch", 3701), /another ZenArch \(an older version or another data folder\)/);
  assert.equal(busyLine("other", 3701), "Port 3700 is busy (another program), so ZenArch uses 3701.");
});
