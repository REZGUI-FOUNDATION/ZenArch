import assert from "node:assert/strict";
import { type ChildProcess, fork } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { isolationFlags } from "../src/core/plugin-flags.ts";
import { parseManifest } from "../src/core/manifest.ts";

const shim = fileURLToPath(new URL("../src/core/plugin-child.mjs", import.meta.url));
type Msg = { t: string; name?: string; message?: string; code?: string; payload?: unknown };

function setup(code: string, fs: string[] = [], extra: Record<string, unknown> = {}) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "zen-child-")));
  const pluginDir = path.join(root, "plugin");
  const dataDir = path.join(root, "data");
  mkdirSync(pluginDir);
  mkdirSync(dataDir);
  writeFileSync(path.join(pluginDir, "index.mjs"), code);
  const manifest = parseManifest({ name: "demo", version: "1.0.0", kind: "automation", permissions: { fs }, ...extra });
  const execArgv = isolationFlags(manifest, { pluginDir, dataDir, shim, userHome: root });
  const child = fork(shim, [], { execArgv, env: {}, serialization: "json" });
  const got: Msg[] = [];
  child.on("message", (m) => got.push(m as Msg));
  const until = (t: string) =>
    new Promise<Msg>((resolve, reject) => {
      const check = () => {
        const m = got.find((x) => x.t === t);
        if (m) return resolve(m);
        if (child.exitCode !== null) return reject(new Error(`exited before ${t}: ${JSON.stringify(got)}`));
        setTimeout(check, 10);
      };
      check();
    });
  child.send({ t: "activate", entry: path.join(pluginDir, "index.mjs"), manifest, options: { greeting: "hi" } });
  return { child, got, until, root, dataDir };
}
const exited = (c: ChildProcess) => new Promise((r) => (c.exitCode !== null ? r(c.exitCode) : c.on("exit", r)));

describe("isolated plugin child (P4-011)", () => {
  it("relays on, emit, events and dispose over IPC", async () => {
    const { child, got, until } = setup(`export default { activate(ctx) {
      ctx.on({ name: "demo.ping" }, (p) => ctx.emit({ name: "demo.pong" }, { n: p.n + 1, g: ctx.options.greeting }));
      ctx.onDispose(() => ctx.emit({ name: "demo.bye" }, {}));
    } };`);
    await until("ready");
    assert.deepEqual(got.find((m) => m.t === "on"), { t: "on", name: "demo.ping" });
    child.send({ t: "event", name: "demo.ping", payload: { n: 1 } });
    assert.deepEqual(await until("emit"), { t: "emit", name: "demo.pong", payload: { n: 2, g: "hi" } });
    child.send({ t: "dispose" });
    await until("disposed");
    assert.ok(got.some((m) => m.t === "emit" && m.name === "demo.bye"));
    await exited(child);
  });

  it("refuses services and the modify chain", async () => {
    const a = setup(`export default { activate() {} };`, [], { requires: ["x"] });
    assert.match(String((await a.until("error")).message), /cannot provide or require/);
    await exited(a.child);
    const b = setup(`export default { activate(ctx) { ctx.modify({ name: "a.b" }, (v) => v); } };`);
    assert.match(String((await b.until("error")).message), /not available/);
    await exited(b.child);
  });
});
