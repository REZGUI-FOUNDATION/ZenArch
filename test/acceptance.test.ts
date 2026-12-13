// Phase-1 acceptance on demo data (#104, PR 4 of 5): no real agents. It starts the same server `zenarch demo`
// starts (without the live writer, so it is deterministic) and checks the promises of the phase:
// token then cookie, the first report, an update within 2 s, and the CLI and MCP agreeing with the stream.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { main } from "../src/cli/main.ts";
import { Journal } from "../src/core/journal.ts";
import type { Sitrep } from "../src/core/sitrep.ts";
import { seedDemoHome } from "../src/demo/writer.ts";
import { handleMessage } from "../src/mcp/protocol.ts";
import { makeTools } from "../src/mcp/tools.ts";
import { serve, type Serving } from "../src/server/serve.ts";

const LIMIT_MS = 2000;
let base = "";
let home = "";
let running: Serving | undefined;
let origin = "";
let cookie = "";

before(async () => {
  base = mkdtempSync(path.join(tmpdir(), "zen-accept-"));
  home = path.join(base, "home");
  const projectsDir = path.join(base, "projects");
  mkdirSync(projectsDir);
  seedDemoHome(home, new Date());
  running = await serve({ home, port: 0, paperclip: false, projectsDir, uiDir: path.join(base, "none") });
  origin = `http://127.0.0.1:${running.server.port}`;
});

after(async () => {
  await running?.stop();
  if (base !== "") rmSync(base, { recursive: true, force: true });
});

/** Read the stream and test each report until `want` returns true; resolves with that report. */
async function untilSitrep(want: (s: Sitrep) => boolean, ms = 8000): Promise<{ sitrep: Sitrep; at: number }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(`${origin}/api/stream`, { headers: { cookie }, signal: ctl.signal });
    assert.equal(res.status, 200);
    const decoder = new TextDecoder();
    let buf = "";
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      buf += decoder.decode(chunk, { stream: true });
      let cut: number;
      while ((cut = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, cut);
        buf = buf.slice(cut + 2);
        const data = /^data: (.*)$/m.exec(block);
        if (!/^event: sitrep$/m.test(block) || !data) continue;
        const sitrep = JSON.parse(data[1]!) as Sitrep;
        if (want(sitrep)) return { sitrep, at: performance.now() };
      }
    }
    throw new Error("the stream ended before the wanted report");
  } finally {
    clearTimeout(timer);
    ctl.abort();
  }
}

const waiting = (s: Sitrep): string[] => s.needsYou.map((n) => n.session).sort();

test("a request without the token or cookie is refused; the start URL swaps the token for a cookie", async () => {
  assert.equal((await fetch(`${origin}/api/sitrep`)).status, 401);
  const start = await fetch(running!.server.startUrl, { redirect: "manual" });
  assert.equal(start.status, 303);
  const set = start.headers.get("set-cookie");
  assert.ok(set, "a cookie is set");
  cookie = set.split(";")[0]!;
  assert.equal((await fetch(`${origin}/api/sitrep`, { headers: { cookie } })).status, 200);
});

test("the first report shows what needs you, a stuck session and the pending approval", async () => {
  const { sitrep } = await untilSitrep(() => true);
  const ask = sitrep.needsYou.find((n) => n.session === "demo-s2");
  assert.ok(ask, "demo-s2 needs you");
  assert.equal(ask.reason, "permission");
  assert.ok(sitrep.sessions.some((s) => s.state === "stuck"), "a session is stuck");
  assert.equal(sitrep.agents.find((c) => c.companyName === "Demo Company")?.pendingApprovals, 1);
});

test("a new record reaches the screen in under 2 s", async (t) => {
  const ctl = new AbortController();
  const res = await fetch(`${origin}/api/stream`, { headers: { cookie }, signal: ctl.signal });
  assert.equal(res.status, 200);
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let sent = 0;
  const deadline = setTimeout(() => ctl.abort(), 8000);
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) throw new Error("the stream ended before the update");
      buf += decoder.decode(value, { stream: true });
      let cut: number;
      while ((cut = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, cut);
        buf = buf.slice(cut + 2);
        const data = /^data: (.*)$/m.exec(block);
        if (!/^event: sitrep$/m.test(block) || !data) continue;
        const sitrep = JSON.parse(data[1]!) as Sitrep;
        if (sent === 0) {
          assert.ok(!waiting(sitrep).includes("demo-s1"), "demo-s1 does not wait yet");
          sent = performance.now();
          new Journal(home).append(
            "hook.notification",
            { session_id: "demo-s1", cwd: "/demo/shop-site", model: "demo-model", hook_event_name: "notification", notification_type: "permission_prompt", message: "Demo: permission needed" },
            { source: "claude-code" },
          );
        } else if (waiting(sitrep).includes("demo-s1")) {
          const ms = Math.round(performance.now() - sent);
          t.diagnostic(`new record to screen: ${ms} ms (limit ${LIMIT_MS} ms)`);
          assert.ok(ms < LIMIT_MS, `took ${ms} ms`);
          return;
        }
      }
    }
  } finally {
    clearTimeout(deadline);
    ctl.abort();
  }
});

test("the CLI and the MCP tool give the same needs-you sessions as the stream", async () => {
  const { sitrep } = await untilSitrep((s) => waiting(s).includes("demo-s1"));
  const out: string[] = [];
  const code = await main(["status", "--json", "--home", home], { out: (s) => out.push(s), err: (s) => out.push(s) });
  assert.equal(code, 0);
  assert.deepEqual(waiting(JSON.parse(out.join("\n")) as Sitrep), waiting(sitrep));
  const reply = handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "zenarch_needs_you", arguments: {} } }, makeTools(home, "0.0.0")) as {
    result: { content: { text: string }[] };
  };
  const listed = (JSON.parse(reply.result.content[0]!.text) as { sessions: { session: string }[] }).sessions.map((s) => s.session).sort();
  assert.deepEqual(listed, waiting(sitrep));
  assert.ok(listed.includes("demo-s2") && listed.includes("demo-s1"));
});
