import assert from "node:assert/strict";
import { request } from "node:http";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { ServerResponse } from "node:http";
import { appendInbox, readMessages } from "../src/core/chat.ts";
import { readKey, readSettings, saveGateway, saveSettings } from "../src/core/local-model.ts";
import type { PartState } from "../src/core/repair/check.ts";
import { historyFor } from "../src/server/assistant-route.ts";
import { assistantRoute } from "../src/server/assistant-route.ts";
import { methodAllowed } from "../src/server/guard.ts";
import { startServer } from "../src/server/http.ts";
import { done, fakeGateway, KEY, sse, text } from "./assistant-fake.ts";
import type { Handler } from "./assistant-fake.ts";

const AT = "2026-12-17T10:00:00.000Z";
const part = (p: string, state: PartState["state"], evidence: PartState["evidence"] = {}, symptom?: PartState["symptom"]): PartState => ({ part: p, state, evidence, checkedAt: AT, since: AT, ...(symptom === undefined ? {} : { symptom }) });
const GOOD = [part("disk", "ok", { freeMb: 50000 }), part("audit", "ok"), part("control", "ok"), part("index", "ok"), part("sensors", "weak", {}, "sensors-silent")];

/** A gateway: its models, then what a chat request does. */
const gate = (ids: string[], chat: Handler, models: Handler = (_p, res) => void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: ids.map((id) => ({ id })) }))): Handler =>
  (p, res, n) => (p.path.endsWith("/models") ? models(p, res, n) : chat(p, res, n));
const hello: Handler = (_p, res) => { sse(res); text(res, "Hello, I am a model on this PC. Try asking about sessions."); done(res); };

async function setup(connect: { claude?: boolean } = {}): Promise<{ home: string; port: number; close(): Promise<void> }> {
  const home = mkdtempSync(path.join(tmpdir(), "zen-connect-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home, {}, { parts: async () => GOOD, claudeConnected: () => connect.claude === true, helloFirstMs: 3000 })] });
  return { home, port: s.port, close: async () => { await s.close(); rmSync(home, { recursive: true, force: true }); } };
}

type Lines = Record<string, unknown>[];
function post(port: number, body: unknown, p = "/api/assistant/connect"): Promise<{ status: number; lines: Lines }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method: "POST", headers: { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" } }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, lines: out.split("\n").filter((l) => l !== "").map((l) => JSON.parse(l) as Record<string, unknown>) }));
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}

/** Every file of the home but the audit log, as bytes: a failed connect must leave this unchanged. */
function snapshot(home: string, dir = home, out: Record<string, string> = {}): Record<string, string> {
  for (const n of readdirSync(dir)) {
    const f = path.join(dir, n);
    if (statSync(f).isDirectory()) { if (n !== "audit") snapshot(home, f, out); } else out[path.relative(home, f)] = readFileSync(f).toString("base64");
  }
  return out;
}

const auditText = (home: string): string => {
  const d = path.join(home, "audit");
  return existsSync(d) ? readdirSync(d).map((n) => readFileSync(path.join(d, n), "utf8")).join("") : "";
};

test("a connect streams its steps, saves only after the hello, and stores the greeting and the check", async () => {
  const g = await fakeGateway(gate(["auto", "m1"], hello));
  const z = await setup();
  try {
    const { status, lines } = await post(z.port, { endpoint: g.url, name: "Mine", key: KEY, lang: "ar" });
    assert.equal(status, 200);
    assert.deepEqual(lines.map((l) => (l["done"] === true ? "done" : `${String(l["step"])}:${String(l["state"])}`)), ["reach:now", "reach:done", "key:now", "key:done", "model:now", "model:done", "hello:now", "hello:done", "check:now", "check:done", "done"]);
    const last = lines.at(-1)!;
    assert.equal(last["model"], "auto");
    assert.equal(last["thread"], "default");
    assert.equal(last["greeted"], true);
    assert.equal(lines[7]!["text"], "Hello, I am a model on this PC. Try asking about sessions.");
    // The hello is a real chat request with the skill, the fixed instruction in Arabic, no tools, and the key.
    const chat = g.posts.filter((p) => p.path.endsWith("/chat/completions"));
    assert.equal(chat.length, 1);
    assert.equal(chat[0]!.auth, `Bearer ${KEY}`);
    assert.equal(chat[0]!.json["tools"], undefined);
    const sent = chat[0]!.json["messages"] as { role: string; content: string }[];
    assert.ok(sent[1]!.content.includes("Arabic") && sent[1]!.content.includes("three short sentences"));
    assert.ok(sent[0]!.content.includes("ZenArch"));
    // Saved: the gateway with its key, active, local on; "" is the automatic model.
    const s = readSettings(z.home);
    assert.equal(s.choice, "local");
    assert.equal(s.local.enabled, true);
    assert.equal(s.local.model, "");
    assert.equal(s.gateways.length, 1);
    assert.equal(s.gateways[0]!.name, "Mine");
    assert.equal(s.gateways[0]!.greeted, true);
    assert.equal(readKey(z.home), KEY);
    // The two messages: the model's greeting, then the check signed ZenArch, rows from the checks.
    const msgs = readMessages(z.home, "_local");
    assert.equal(msgs.length, 2);
    assert.equal(msgs[0]!.from, undefined);
    assert.equal(msgs[1]!.from, "zenarch");
    assert.deepEqual(msgs[1]!.data?.rows.map((r) => `${r.id}:${r.state}`), ["gateway:ok", "model:ok", "server:ok", "sensors:weak", "disk:ok", "claude-code:off"]);
    assert.equal(msgs[1]!.data?.rows[3]!.more, "sensors-silent");
    assert.deepEqual(lines[9]!["rows"], msgs[1]!.data?.rows);
    // Later, a message of ZenArch reaches the model as a plain line that names its source.
    const turns = historyFor(z.home);
    assert.equal(turns[0]!.role, "assistant");
    assert.equal(turns[1]!.role, "user");
    assert.ok(turns[1]!.content.startsWith("[A message from ZenArch itself, not from you:"));
    // The audit has the id, the steps and no key.
    const audit = auditText(z.home);
    assert.ok(audit.includes("assistant.connect") && audit.includes(s.gateways[0]!.id) && audit.includes('"hello"'));
    assert.ok(!audit.includes(KEY));
    for (const l of lines) assert.ok(!JSON.stringify(l).includes(KEY));
  } finally {
    await z.close();
    await g.close();
  }
});

test("a gateway that asks for a key: needs-key without one, key-refused with one; nothing is written", async () => {
  const g = await fakeGateway(gate([], hello, (_p, res) => void res.writeHead(401).end()));
  const z = await setup();
  try {
    const before = snapshot(z.home);
    const none = await post(z.port, { endpoint: g.url });
    assert.deepEqual(none.lines.at(-1), { step: "key", state: "failed", code: "needs-key", error: "the gateway asks for a key" });
    const wrong = await post(z.port, { endpoint: g.url, key: KEY });
    assert.equal(wrong.lines.at(-1)!["code"], "key-refused");
    assert.ok(!JSON.stringify(wrong.lines).includes(KEY));
    assert.deepEqual(snapshot(z.home), before);
    assert.ok(!auditText(z.home).includes(KEY));
    assert.ok(auditText(z.home).includes("needs-key"));
  } finally {
    await z.close();
    await g.close();
  }
});

test("a closed port fails at reach, an unknown model at model, and the files stay as they were", async () => {
  const g = await fakeGateway(gate(["m1"], hello));
  const z = await setup();
  try {
    const before = snapshot(z.home);
    const closed = await post(z.port, { endpoint: "http://127.0.0.1:9/v1" });
    assert.deepEqual([closed.lines.at(-1)!["step"], closed.lines.at(-1)!["code"]], ["reach", "unreachable"]);
    const missing = await post(z.port, { endpoint: g.url, model: "nope" });
    assert.deepEqual([missing.lines.at(-1)!["step"], missing.lines.at(-1)!["code"]], ["model", "no-model"]);
    assert.deepEqual(snapshot(z.home), before);
  } finally {
    await z.close();
    await g.close();
  }
});

test("another model is tried after a failure, at most three; the model that answered is saved", async () => {
  const g = await fakeGateway(gate(["m1", "m2", "m3", "m4"], (p, res) => (p.json["model"] === "m3" ? hello(p, res, 0) : void res.writeHead(500).end())));
  const z = await setup();
  try {
    const { lines } = await post(z.port, { endpoint: g.url });
    assert.equal(lines.at(-1)!["model"], "m3");
    assert.equal(lines.at(-1)!["automatic"], false);
    assert.equal(readSettings(z.home).local.model, "m3");
    assert.equal(g.posts.filter((p) => p.path.endsWith("/chat/completions")).length, 3);
    assert.equal(readMessages(z.home, "_local")[1]!.data?.rows[1]!.state, "weak");
  } finally {
    await z.close();
    await g.close();
  }
});

test("three models failing end the hello with the last code and write nothing", async () => {
  const g = await fakeGateway(gate(["m1", "m2", "m3", "m4"], (_p, res) => void res.writeHead(500).end()));
  const z = await setup();
  try {
    const before = snapshot(z.home);
    const { lines } = await post(z.port, { endpoint: g.url });
    assert.deepEqual([lines.at(-1)!["step"], lines.at(-1)!["code"]], ["hello", "gateway-error"]);
    assert.equal(g.posts.filter((p) => p.path.endsWith("/chat/completions")).length, 3);
    assert.deepEqual(snapshot(z.home), before);
  } finally {
    await z.close();
    await g.close();
  }
});

test("a key or quota error stops at the first model", async () => {
  for (const [status, code] of [[401, "key-refused"], [429, "quota"]] as const) {
    const g = await fakeGateway(gate(["m1", "m2", "m3"], (_p, res) => void res.writeHead(status).end()));
    const z = await setup();
    try {
      const before = snapshot(z.home);
      const { lines } = await post(z.port, { endpoint: g.url });
      assert.equal(lines.at(-1)!["code"], code);
      assert.equal(g.posts.filter((p) => p.path.endsWith("/chat/completions")).length, 1);
      assert.deepEqual(snapshot(z.home), before);
    } finally {
      await z.close();
      await g.close();
    }
  }
});

test("a model that stays silent is slow, and the limit is the first byte", async () => {
  const g = await fakeGateway(gate(["m1"], (_p, res) => void res.writeHead(200, { "content-type": "text/event-stream" })));
  const home = mkdtempSync(path.join(tmpdir(), "zen-connect-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home, {}, { parts: async () => GOOD, claudeConnected: () => false, helloFirstMs: 300 })] });
  try {
    const { lines } = await post(s.port, { endpoint: g.url });
    assert.deepEqual([lines.at(-1)!["step"], lines.at(-1)!["code"]], ["hello", "slow"]);
    assert.equal(existsSync(path.join(home, "assistant.json")), false);
  } finally {
    await s.close();
    await g.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a gateway already saved is reused, its saved key goes to it, and a second connect skips the messages unless again", async () => {
  const g = await fakeGateway(gate(["m1"], hello));
  const z = await setup();
  try {
    const id = saveGateway(z.home, { name: "Saved", endpoint: g.url, key: KEY });
    const first = await post(z.port, { gatewayId: id });
    assert.equal(first.lines.at(-1)!["gatewayId"], id);
    assert.equal(readSettings(z.home).gateways.length, 1);
    assert.equal(g.posts.at(-1)!.auth, `Bearer ${KEY}`);
    assert.equal(readMessages(z.home, "_local").length, 2);
    const second = await post(z.port, { endpoint: g.url });
    assert.equal(second.lines.at(-1)!["greeted"], false);
    assert.equal(second.lines.some((l) => l["step"] === "hello" && l["state"] === "done"), true);
    assert.equal(readSettings(z.home).gateways.length, 1, "no duplicate for the same endpoint");
    assert.equal(readMessages(z.home, "_local").length, 2);
    const again = await post(z.port, { gatewayId: id, again: true });
    assert.equal(again.lines.at(-1)!["greeted"], true);
    const threadId = again.lines.at(-1)!["thread"] as string;
    assert.notEqual(threadId, "default", "the default thread is not empty any more");
    assert.equal(readMessages(z.home, `_local_${threadId}`).length, 2);
  } finally {
    await z.close();
    await g.close();
  }
});

test("a known place by kind and port, and a refused one", async () => {
  const g = await fakeGateway(gate(["m1"], hello));
  const port = Number(new URL(g.url).port);
  const home = mkdtempSync(path.join(tmpdir(), "zen-connect-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home, { places: [{ kind: "fake", name: "Fake place", port }] }, { parts: async () => GOOD, claudeConnected: () => true })] });
  try {
    const ok = await post(s.port, { kind: "fake", port });
    assert.equal(ok.lines.at(-1)!["done"], true);
    assert.equal(readSettings(home).gateways[0]!.name, "Fake place");
    assert.equal(readMessages(home, "_local")[1]!.data?.rows[5]!.state, "ok");
    assert.equal((await post(s.port, { kind: "fake", port: 1 })).status, 400);
    assert.equal((await post(s.port, { endpoint: "http://example.com/v1" })).status, 400);
    assert.equal((await post(s.port, {})).status, 400);
    assert.equal((await post(s.port, { gatewayId: "nope" })).status, 400);
  } finally {
    await s.close();
    await g.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a connect while another runs gets 409", async () => {
  let release: () => void = () => undefined;
  const hold = new Promise<void>((r) => (release = r));
  const g = await fakeGateway(gate(["m1"], (p, res) => void hold.then(() => hello(p, res, 0))));
  const z = await setup();
  try {
    const first = post(z.port, { endpoint: g.url });
    while (!g.posts.some((p) => p.path.endsWith("/chat/completions"))) await new Promise((r) => setTimeout(r, 20));
    assert.equal((await post(z.port, { endpoint: g.url })).status, 409);
    release();
    assert.equal((await first).lines.at(-1)!["done"], true);
  } finally {
    release();
    await z.close();
    await g.close();
  }
});

test("a page that closes during the hello stops the request and saves nothing", async () => {
  let gone: () => void = () => undefined;
  const closed = new Promise<void>((r) => (gone = r));
  const g = await fakeGateway(gate(["m1"], (_p, res: ServerResponse) => { res.on("close", gone); res.writeHead(200, { "content-type": "text/event-stream" }); }));
  const z = await setup();
  try {
    const before = snapshot(z.home);
    await new Promise<void>((resolve) => {
      const req = request({ host: "127.0.0.1", port: z.port, path: "/api/assistant/connect", method: "POST", headers: { host: `127.0.0.1:${z.port}`, "x-zenarch-token": "tok", origin: `http://127.0.0.1:${z.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" } }, (res) => {
        res.on("data", (c: Buffer) => { if (c.toString().includes('"hello"')) { req.destroy(); resolve(); } });
      });
      req.on("error", () => undefined);
      req.end(JSON.stringify({ endpoint: g.url }));
    });
    await closed;
    assert.deepEqual(snapshot(z.home), before);
  } finally {
    await z.close();
    await g.close();
  }
});

test("a new thread is used when the default one has messages", async () => {
  const g = await fakeGateway(gate(["m1"], hello));
  const z = await setup();
  try {
    appendInbox(z.home, "_local", "an old question");
    const { lines } = await post(z.port, { endpoint: g.url });
    const thread = lines.at(-1)!["thread"] as string;
    assert.match(thread, /^[a-z0-9]{8,32}$/);
    assert.equal(readMessages(z.home, "_local").length, 1);
    assert.equal(readMessages(z.home, `_local_${thread}`).length, 2);
  } finally {
    await z.close();
    await g.close();
  }
});

test("the route is a write path and refuses a GET", async () => {
  assert.equal(methodAllowed("POST", "/api/assistant/connect"), true);
  const z = await setup();
  try {
    saveSettings(z.home, { choice: "claude" });
    const res = await new Promise<number>((resolve) => request({ host: "127.0.0.1", port: z.port, path: "/api/assistant/connect", method: "GET", headers: { host: `127.0.0.1:${z.port}`, "x-zenarch-token": "tok" } }, (r) => { r.resume(); resolve(r.statusCode ?? 0); }).end());
    assert.equal(res, 405);
  } finally {
    await z.close();
  }
});
