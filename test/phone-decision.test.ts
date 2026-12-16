// Task P6-009 (milestone M6-A): a decision answered from a phone, end to end, with no browser. The real hook process
// asks; the phone pairs with the code from the PC, opens the page's address, reads the live stream through the second
// listener and answers with the card's own code; the hook prints the decision; the audit names the human and the phone.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { PairingCodes, revokePhone } from "../src/core/phones.ts";
import { pairRoute } from "../src/server/pair-route.ts";
import { phoneHost, startPhoneListener } from "../src/server/phone-listener.ts";
import { phoneRoutes } from "../src/server/serve.ts";
import { createStream } from "../src/server/sse.ts";
import { answerDecision, parseDecisions } from "../ui/src/lib/decisions.ts";
import type { Decision } from "../ui/src/lib/decisions.ts";
import { screenOf } from "../ui/src/lib/places.ts";

const ADDRESS = "192.168.1.20";
const HOOK = path.resolve("src/sensors/decide.mjs");

function ask(home: string, command: string): Promise<{ code: number | null; stdout: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [HOOK], { env: { ...process.env, ZENARCH_HOME: home, ZENARCH_DECIDE_WAIT_MS: "20000" } });
    let stdout = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.on("close", (code) => resolve({ code, stdout }));
    child.stdin.end(JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "sess-1", cwd: "/work/zen", tool_name: "Bash", tool_input: { command } }));
  });
}

/** A browser on the phone: it sends the listener's Host and Origin, and keeps the cookie it was given. */
function browser(port: number) {
  const host = phoneHost(ADDRESS, port);
  let cookie = "";
  const open = (p: string, init: RequestInit, onData: (text: string, stop: () => void) => void) => new Promise<{ status: number; body: string }>((resolve, reject) => {
    const extra = init.method === "POST" ? { "content-type": "application/json", origin: `http://${host}`, "sec-fetch-site": "same-origin" } : {};
    let body = "";
    const req = request({ host: "127.0.0.1", port, path: p, method: init.method ?? "GET", headers: { host, ...(cookie === "" ? {} : { cookie }), ...extra } }, (res) => {
      const set = res.headers["set-cookie"]?.[0];
      if (set !== undefined) cookie = set.split(";")[0]!;
      const end = () => resolve({ status: res.statusCode ?? 0, body });
      res.on("data", (c: Buffer) => { body += c.toString(); onData(body, () => { end(); req.destroy(); }); });
      res.on("end", end);
    });
    req.on("error", reject);
    req.end(init.body as string | undefined);
  });
  const get = (p: string, init: RequestInit = {}) => open(p, init, () => undefined);
  const fetchLike = (async (p: string, init?: RequestInit) => {
    const r = await get(p, init);
    return new Response(r.body, { status: r.status });
  }) as typeof fetch;
  /** The first waiting request the live stream brings, as the card reads it. */
  const firstCard = async (): Promise<Decision> => {
    let card: Decision | undefined;
    await open("/api/stream", {}, (text, stop) => {
      for (const m of text.matchAll(/^event: decisions\ndata: (.*)\n$/gm)) card ??= parseDecisions(m[1]!)?.[0];
      if (card !== undefined) stop();
    });
    assert.ok(card);
    return card;
  };
  return { get, fetchLike, firstCard };
}

test("a decision answered from a paired phone reaches the hook, audited as the human on that phone", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-phone-e2e-"));
  const ui = path.join(home, "ui");
  mkdirSync(ui);
  writeFileSync(path.join(ui, "index.html"), "<title>ZenArch</title>");
  const codes = new PairingCodes();
  const stream = createStream(home, { pollMs: 200 });
  const listener = await startPhoneListener({ home, address: ADDRESS, port: 0, bind: "127.0.0.1", pair: pairRoute(home, codes), routes: phoneRoutes(home, ui, stream.route) });
  try {
    const phone = browser(listener.port);
    assert.equal((await phone.get("/")).status, 401, "not paired yet");
    const code = codes.create(home, { kind: "human" }).code;
    const paired = await phone.get("/pair", { method: "POST", body: JSON.stringify({ code, name: "my phone" }) });
    assert.ok(paired.status === 200 || paired.status === 201, `pairing: ${paired.status}`);
    const page = await phone.get("/");
    assert.deepEqual([page.status, page.body.includes("ZenArch")], [200, true]);
    assert.equal(screenOf("", ["command", "needs", "settings"], true), "needs", "the page opens on Needs you");

    const hook = ask(home, "npm publish");
    const card = await phone.firstCard();
    assert.deepEqual([card.tool, card.input], ["Bash", "npm publish"]);
    assert.equal((await answerDecision(card.id, "allow", undefined, phone.fetchLike, true)).ok, false, "a phone never makes a remembered approval");
    assert.deepEqual(await answerDecision(card.id, "allow", undefined, phone.fetchLike), { ok: true });
    const out = await hook;
    assert.equal(out.code, 0);
    assert.equal((JSON.parse(out.stdout) as { hookSpecificOutput: { decision: { behavior: string } } }).hookSpecificOutput.decision.behavior, "allow");

    const entries = () => readdirSync(path.join(home, "audit")).flatMap((f) => readFileSync(path.join(home, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { actor: string; action: string; target?: string; detail: Record<string, unknown> }));
    const pair = entries().find((e) => e.action === "phone.pair")!;
    const answers = entries().filter((e) => e.action === "decision.answer");
    assert.equal(answers.length, 1);
    assert.deepEqual([answers[0]!.actor, answers[0]!.target, answers[0]!.detail["behavior"]], ["board", card.id, "allow"], "the human answered");
    assert.equal(answers[0]!.detail["source"], `phone:${pair.target}`, "on this paired phone");
    assert.equal(new AuditLog(home).verify().ok, true);

    const second = ask(home, "npm unpublish");
    const next = await phone.firstCard();
    revokePhone(home, { kind: "human" }, pair.target!);
    assert.equal((await answerDecision(next.id, "allow", undefined, phone.fetchLike)).ok, false, "a revoked phone answers nothing");
    assert.equal(entries().filter((e) => e.action === "decision.answer").length, 1);
    writeFileSync(path.join(home, "decisions", "answers", `${next.id}.json`), "{}"); // end the waiting hook: not an answer it accepts
    const left = await second;
    assert.ok(!left.stdout.includes("\"allow\""), "the agent's own prompt decides");
  } finally {
    stream.close();
    await listener.close();
  }
});
