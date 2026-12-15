// Task P5-014: zenarch bridge forwards only bridge-event lines of a tool's output, through /connect.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { runBridge, lineForwarder } from "../src/cli/bridge.ts";
import { addConnection } from "../src/core/connections.ts";
import { Journal } from "../src/core/journal.ts";
import { connectRoute } from "../src/server/connect-route.ts";
import { startServer } from "../src/server/http.ts";
import { writeServerFile } from "../src/server/server-file.ts";

const io = () => {
  const err: string[] = [];
  return { err, io: { out: () => undefined, err: (s: string) => err.push(s) } };
};

describe("zenarch bridge (P5-014)", () => {
  it("keeps only event lines, across chunk boundaries and CRLF", () => {
    const got: string[] = [];
    const f = lineForwarder((t) => got.push(t));
    f.feed('compiling...\n{"v":1,"state":"wor');
    f.feed('king"}\r\nnot json {\n{"v":1,"state":"nope"}\n');
    f.feed('{"v":1,"state":"idle"}');
    f.end();
    assert.deepEqual(got, ['{"v":1,"state":"working"}', '{"v":1,"state":"idle"}']);
  });

  it("runs the tool, returns its exit code, and journals its events through /connect", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-bridge-"));
    const { token } = addConnection(home, { kind: "human" }, { name: "script", kind: "tool" });
    const s = await startServer({ home, port: 0, token: "server-token", connect: connectRoute(home) });
    writeServerFile(home, { pid: process.pid, port: s.port, token: "a".repeat(43), version: "test" });
    const tool = path.join(home, "tool.mjs");
    writeFileSync(tool, 'console.log("hello");\nconsole.log(JSON.stringify({ v: 1, state: "working", message: "step 1" }));\nconsole.log("secret output that must not be sent");\nconsole.log(JSON.stringify({ v: 1, state: "idle" }));\nprocess.exit(3);\n');
    const env = { ZENARCH_HOME: home, ZENARCH_CONNECTION: token };
    let shown = "";
    let code: number;
    try {
      code = await runBridge(["--", process.execPath, tool], io().io, env, (c) => (shown += c.toString()));
    } finally {
      await s.close();
    }
    assert.match(shown, /hello[\s\S]*secret output/, "all output is passed through to the terminal");
    assert.equal(code, 3);
    const recs = new Journal(home).readAll().records;
    assert.deepEqual(recs.map((r) => (r.data as { state: string }).state), ["working", "idle"]);
    assert.equal(JSON.stringify(recs).includes("secret output"), false);
  });

  it("needs a command and a connection token", async () => {
    const a = io();
    assert.equal(await runBridge(["--"], a.io, { ZENARCH_CONNECTION: "f".repeat(64) }), 2);
    assert.equal(await runBridge(["--", "node"], a.io, {}), 2);
  });
});
