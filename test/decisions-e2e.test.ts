// End to end (P2-009, #177): the real hook process writes a request, the live stream brings it to the card's
// parser, the card's answer call goes through the real server, and the hook prints the decision Claude Code reads.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/core/audit.ts";
import { decisionsRoute } from "../src/server/decisions-route.ts";
import { startServer } from "../src/server/http.ts";
import { createStream } from "../src/server/sse.ts";
import { answerDecision, parseDecisions } from "../ui/src/lib/decisions.ts";
import type { Decision } from "../ui/src/lib/decisions.ts";

const HOOK = path.resolve("src/sensors/decide.mjs");

function runHook(home: string, input: object): Promise<{ code: number | null; stdout: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [HOOK], { env: { ...process.env, ZENARCH_HOME: home, ZENARCH_DECIDE_WAIT_MS: "20000" } });
    let stdout = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.on("close", (code) => resolve({ code, stdout }));
    child.stdin.end(JSON.stringify(input));
  });
}

/** Every `decisions` event of the stream, as the card parses it; `until` decides when to stop listening. */
function watchDecisions(port: number, until: (lists: Decision[][]) => boolean): Promise<Decision[][]> {
  return new Promise((resolve, reject) => {
    const lists: Decision[][] = [];
    const req = request({ host: "127.0.0.1", port, path: "/api/stream", headers: { "x-zenarch-token": "tok" } }, (res) => {
      let buf = "";
      res.on("data", (chunk) => {
        buf += chunk;
        let cut: number;
        while ((cut = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, cut);
          buf = buf.slice(cut + 2);
          const data = /^event: decisions\ndata: (.*)$/m.exec(block)?.[1];
          const list = data === undefined ? undefined : parseDecisions(data);
          if (list) lists.push(list);
          if (until(lists)) { req.destroy(); resolve(lists); return; }
        }
      });
    });
    req.on("error", (e) => (until(lists) ? undefined : reject(e)));
    req.end();
    setTimeout(() => { req.destroy(); reject(new Error(`timeout, saw ${JSON.stringify(lists)}`)); }, 15_000).unref();
  });
}

test("hook to card to answer to hook output, with the audit entry", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-e2e-"));
  const stream = createStream(home, { pollMs: 200 });
  const s = await startServer({ home, port: 0, token: "tok", routes: [stream.route, decisionsRoute(home)] });
  // The card's own answer call, sent as the browser would (cookie replaced by the token header).
  const browserFetch = ((url: string, init?: RequestInit) =>
    fetch(`http://127.0.0.1:${s.port}${url}`, { ...init, headers: { ...(init?.headers as Record<string, string>), "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin" } })) as typeof fetch;
  try {
    const seen = watchDecisions(s.port, (lists) => lists.some((l) => l.length === 1));
    const hook = runHook(home, { hook_event_name: "PermissionRequest", session_id: "sess-1", cwd: "/work/zen", tool_name: "Bash", tool_input: { command: "npm   publish" } });
    const card = (await seen).find((l) => l.length === 1)![0]!;
    assert.deepEqual([card.tool, card.input, card.session, card.cwd], ["Bash", "npm publish", "sess-1", "/work/zen"]);

    const gone = watchDecisions(s.port, (lists) => lists.at(-1)?.length === 0);
    assert.deepEqual(await answerDecision(card.id, "deny", "not tonight", browserFetch), { ok: true });
    const out = await hook;
    assert.equal(out.code, 0);
    assert.deepEqual(JSON.parse(out.stdout), { hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "deny", message: "not tonight" } } });
    await gone; // the card leaves once the hook has cleaned its files

    const log = new AuditLog(home);
    assert.deepEqual(log.verify(), { ok: true, count: 1 });
    assert.deepEqual(await answerDecision(card.id, "allow", undefined, browserFetch), { ok: false, why: "Nothing was sent: this request is over. It was answered in the session, or the session went on." });
  } finally {
    stream.close();
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});
