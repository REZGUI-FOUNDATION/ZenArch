import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { readMessages, writeLink } from "../src/core/chat.ts";
import type { LaunchPlan } from "../src/core/launch.ts";
import { saveFolder } from "../src/core/launch.ts";
import { setLeadMark } from "../src/core/leads.ts";
import { startServer } from "../src/server/http.ts";
import { leadRoute } from "../src/server/lead-route.ts";

const decode = (b64: string): string => Buffer.from(b64, "base64").toString("utf16le");

test("POST /api/lead/wake: a terminal with the brief as first message, else the live marked lead; checks first", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-lead-"));
  const work = mkdtempSync(path.join(tmpdir(), "zen-lwork-"));
  const started: LaunchPlan[] = [];
  let terminal: string | null = "wt";
  const s = await startServer({ home, port: 0, token: "tok", routes: [leadRoute(home, { platform: "win32", detect: () => terminal, start: async (p) => void started.push(p), pluginReady: () => true })] });
  const url = `http://127.0.0.1:${s.port}/api/lead/wake`;
  const headers = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" };
  const post = async (body: unknown, h: Record<string, string> = headers) => {
    const r = await fetch(url, { method: "POST", headers: h, body: JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, body: (text.startsWith("{") ? JSON.parse(text) : { text }) as Record<string, unknown> };
  };
  try {
    assert.equal((await post({}, { ...headers, origin: "http://evil.example" })).status, 403);
    assert.equal((await post({})).status, 400, "no saved folder and no live lead");
    assert.equal(started.length, 0);
    saveFolder(home, work);
    terminal = null;
    assert.equal((await post({})).status, 400, "no terminal");
    terminal = "wt";
    assert.equal((await post({ question: 5 })).status, 400);
    const r = await post({ question: "Where are we?" });
    assert.deepEqual(r, { status: 200, body: { ok: true, via: "launch", terminal: "wt" } });
    assert.equal(started.length, 1);
    const line = decode(started[0]!.args.at(-1)!);
    assert.match(line, /claude 'ZenArch woke you \(human\)\. Read the wake brief in .+wake-.+\.md and act on its question\.' --channels plugin:zenarch@zenarch-local$/);
    writeLink(home, { sessionId: "lead-1", pid: process.pid, cwd: work, startedAt: new Date().toISOString() });
    setLeadMark(home, { kind: "human" }, "session:lead-1", true);
    const c = await post({ question: "And now?" });
    assert.deepEqual(c, { status: 200, body: { ok: true, via: "channel", session: "lead-1" } });
    assert.equal(started.length, 1, "no second terminal");
    assert.ok(readMessages(home, "lead-1")[0]!.text.includes("> And now?"));
    assert.equal((await fetch(url, { headers: { "x-zenarch-token": "tok" } })).status, 405);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
  }
});
