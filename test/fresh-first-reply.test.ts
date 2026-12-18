// P6-138 (automatic half): from an empty home to a first reply, driven through the API exactly as the connect screen does:
// detect, connect (every ndjson line), then one chat message. A fake OpenAI-compatible gateway stands where Ollama or a
// keyed router would be. The human half (one new person, timed) is in docs/design/P6-138-first-reply-trial.md.
// Discovery uses the existing test seam of assistantRoute: its `places` option points the fixed table at the fake port.
import assert from "node:assert/strict";
import { request } from "node:http";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { ServerResponse } from "node:http";
import { readMessages } from "../src/core/chat.ts";
import { KNOWN_PLACES } from "../src/core/gateway-discovery.ts";
import type { Place } from "../src/core/gateway-discovery.ts";
import { readKey, readSettings } from "../src/core/local-model.ts";
import type { PartState } from "../src/core/repair/check.ts";
import { assistantRoute } from "../src/server/assistant-route.ts";
import { startServer } from "../src/server/http.ts";
import { done, fakeGateway, KEY, sse, text } from "./assistant-fake.ts";
import type { Handler, Posted } from "./assistant-fake.ts";

const AT = "2026-12-18T10:00:00.000Z";
const part = (p: string, state: PartState["state"]): PartState => ({ part: p, state, evidence: {}, checkedAt: AT, since: AT });
const GOOD = ["disk", "audit", "control", "index", "sensors"].map((p) => part(p, "ok"));
const GREETING = "Hi, I am a model on this PC. Ask me what ZenArch can do.";
const ANSWER = "ZenArch shows your agents and asks you before anything risky.";
const BOUND_MS = 20_000; // generous: the time is printed, this only catches a hang

interface Reply { status: number; body: string }
const json = (res: ServerResponse, status: number, body: unknown): void => void res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

/** A gateway that answers the model list, the root (a sign), and chat: the first chat is the hello, later ones the reply. */
function gateway(home: string, ids: string[], o: { root?: string; key?: string } = {}): { handler: Handler; seen: { chats: number; atHello?: { gateways: number; enabled: boolean } } } {
  const seen: { chats: number; atHello?: { gateways: number; enabled: boolean } } = { chats: 0 };
  const handler: Handler = (p: Posted, res) => {
    if (o.key !== undefined && p.auth !== `Bearer ${o.key}`) return void res.writeHead(401).end();
    if (p.path === "/") return void res.writeHead(200, { "content-type": "text/plain" }).end(o.root ?? "");
    if (p.path.endsWith("/models")) return json(res, 200, { data: ids.map((id) => ({ id })) });
    seen.chats += 1;
    if (seen.chats === 1) {
      // The hello is on its way: nothing may be saved yet.
      const s = readSettings(home);
      seen.atHello = { gateways: s.gateways.length, enabled: s.local.enabled };
    }
    sse(res);
    text(res, seen.chats === 1 ? GREETING : ANSWER);
    done(res);
  };
  return { handler, seen };
}

async function setup(): Promise<{ home: string; close(): Promise<void> }> {
  const home = mkdtempSync(path.join(tmpdir(), "zen-fresh-")); // empty: nothing in it yet
  return { home, close: async () => rmSync(home, { recursive: true, force: true }) };
}

async function serve(home: string, places: Place[]): Promise<{ port: number; close(): Promise<void> }> {
  return startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home, { places }, { parts: async () => GOOD, claudeConnected: () => false })] });
}

function post(port: number, p: string, body: unknown, onLine?: (line: string) => void): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method: "POST", headers: { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" } }, (res) => {
      let out = "";
      res.on("data", (c: Buffer) => (out += c.toString("utf8")));
      res.on("end", () => {
        for (const l of out.split("\n")) if (l !== "") onLine?.(l);
        resolve({ status: res.statusCode ?? 0, body: out });
      });
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}
const lines = (r: Reply): Record<string, unknown>[] => r.body.split("\n").filter((l) => l !== "").map((l) => JSON.parse(l) as Record<string, unknown>);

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
const stepsOf = (ls: Record<string, unknown>[]): string[] => ls.map((l) => (l["done"] === true ? "done" : `${String(l["step"])}:${String(l["state"])}`));

test("fresh home to first reply: an Ollama-like gateway, found, connected, greeted, and answering", async () => {
  const z = await setup();
  const gw = gateway(z.home, ["llama3.2:3b", "nomic-embed-text"], { root: "Ollama is running" });
  const g = await fakeGateway(gw.handler);
  const port = Number(new URL(g.url).port);
  const ollama = { ...KNOWN_PLACES.find((p) => p.kind === "ollama")!, port }; // the real sign of the real place, on the fake port
  const s = await serve(z.home, [ollama]);
  try {
    assert.deepEqual(readdirSync(z.home), [], "the home starts empty");
    const t0 = performance.now();
    // 1 detect
    const found = await post(s.port, "/api/assistant/detect", {});
    assert.equal(found.status, 200);
    const rows = (JSON.parse(found.body) as { gateways: Record<string, unknown>[] }).gateways;
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0]!["kind"], rows[0]!["state"], rows[0]!["confirmed"], rows[0]!["suggested"]], ["ollama", "ready", true, "llama3.2:3b"]);
    assert.deepEqual(readdirSync(z.home), [], "finding saves nothing");
    // 2 connect, as the screen sends it: kind and port of the row found
    const conn = await post(s.port, "/api/assistant/connect", { kind: rows[0]!["kind"], port: rows[0]!["port"], lang: "en" });
    assert.equal(conn.status, 200);
    const ls = lines(conn);
    assert.deepEqual(stepsOf(ls), ["reach:now", "reach:done", "key:now", "key:done", "model:now", "model:done", "hello:now", "hello:done", "check:now", "check:done", "done"]);
    const last = ls.at(-1)!;
    assert.equal(last["greeted"], true);
    assert.equal(last["model"], "llama3.2:3b", "a chat model chosen by code, not the embedding model");
    assert.equal(last["thread"], "default");
    assert.deepEqual(gw.seen.atHello, { gateways: 0, enabled: false }, "nothing was saved before the hello was sent");
    const st = readSettings(z.home);
    assert.equal(st.gateways.length, 1);
    assert.equal(st.local.enabled, true);
    const msgs = readMessages(z.home, "_local");
    assert.equal(msgs.length, 2);
    assert.equal(msgs[0]!.text, GREETING);
    assert.equal(msgs[1]!.from, "zenarch");
    assert.equal(msgs[1]!.data?.rows[0]?.id, "gateway");
    // 3 one chat message, a streamed reply
    const deltas: string[] = [];
    const chat = await post(s.port, "/api/chat/local", { text: "What can you do?" }, (l) => {
      const d = (JSON.parse(l) as { delta?: unknown }).delta;
      if (typeof d === "string") deltas.push(d);
    });
    const ms = Math.round(performance.now() - t0);
    console.log(`fresh-first-reply: detect to first reply took ${ms} ms`);
    assert.equal(chat.status, 200);
    const cl = lines(chat);
    assert.ok(cl.some((l) => "message" in l) && deltas.join("") === ANSWER, "the reply streams in pieces");
    assert.equal((cl.at(-1)!["reply"] as { text?: string }).text, ANSWER);
    assert.ok(!cl.some((l) => "error" in l));
    assert.equal(readMessages(z.home, "_local").length, 4, "greeting, check, question, answer");
    assert.ok(ms < BOUND_MS, `took ${ms} ms`);
    assert.equal(gw.seen.chats, 2);
  } finally {
    await s.close();
    await g.close();
    await z.close();
  }
});

test("fresh home to first reply: a keyed router with an automatic route; the key is never shown", async () => {
  const z = await setup();
  const gw = gateway(z.home, ["auto", "m1"], { key: KEY });
  const g = await fakeGateway(gw.handler);
  const port = Number(new URL(g.url).port);
  const s = await serve(z.home, [{ kind: "omniroute", name: "OmniRoute", port }]);
  const bodies: string[] = [];
  try {
    const found = await post(s.port, "/api/assistant/detect", {});
    bodies.push(found.body);
    const row = (JSON.parse(found.body) as { gateways: Record<string, unknown>[] }).gateways[0]!;
    assert.equal(row["state"], "needs-key");
    const ask = { kind: row["kind"], port: row["port"], lang: "en" };
    const none = await post(s.port, "/api/assistant/connect", ask);
    bodies.push(none.body);
    assert.deepEqual([lines(none).at(-1)!["step"], lines(none).at(-1)!["code"]], ["key", "needs-key"]);
    assert.deepEqual(readdirSync(z.home).filter((n) => n !== "audit"), [], "no key, nothing saved");
    const conn = await post(s.port, "/api/assistant/connect", { ...ask, key: KEY });
    bodies.push(conn.body);
    const last = lines(conn).at(-1)!;
    assert.deepEqual([last["done"], last["greeted"], last["model"], last["automatic"]], [true, true, "auto", true]);
    assert.equal(readSettings(z.home).local.model, "", "the automatic model is saved as no choice");
    assert.deepEqual(gw.seen.atHello, { gateways: 0, enabled: false });
    assert.equal(readKey(z.home), KEY, "the key is kept in the key store, for the next request");
    const chat = await post(s.port, "/api/chat/local", { text: "Hello again" });
    bodies.push(chat.body);
    assert.equal((lines(chat).at(-1)!["reply"] as { text?: string }).text, ANSWER);
    const thread = JSON.stringify(readMessages(z.home, "_local"));
    for (const b of [...bodies, thread, auditText(z.home), JSON.stringify(readSettings(z.home))]) assert.ok(!b.includes(KEY), "the key appears nowhere a person or an agent can read");
  } finally {
    await s.close();
    await g.close();
    await z.close();
  }
});

test("fresh home: the gateway refuses the key, the connect stops at the key step and nothing is saved", async () => {
  const z = await setup();
  const g = await fakeGateway((_p, res) => void res.writeHead(401).end());
  const port = Number(new URL(g.url).port);
  const s = await serve(z.home, [{ kind: "omniroute", name: "OmniRoute", port }]);
  try {
    const found = await post(s.port, "/api/assistant/detect", {});
    assert.equal((JSON.parse(found.body) as { gateways: { state: string }[] }).gateways[0]!.state, "needs-key");
    const before = snapshot(z.home);
    const conn = await post(s.port, "/api/assistant/connect", { kind: "omniroute", port, key: KEY });
    const ls = lines(conn);
    assert.deepEqual(stepsOf(ls), ["reach:now", "reach:done", "key:now", "key:failed"]);
    assert.deepEqual(ls.at(-1), { step: "key", state: "failed", code: "key-refused", error: "the gateway refused the key" });
    assert.ok(!conn.body.includes(KEY));
    assert.deepEqual(snapshot(z.home), before, "no file changed");
    assert.equal(readSettings(z.home).gateways.length, 0);
    assert.equal(readMessages(z.home, "_local").length, 0);
    assert.ok(!auditText(z.home).includes(KEY));
    assert.equal(g.posts.filter((p) => p.path.endsWith("/chat/completions")).length, 0, "no hello was sent");
  } finally {
    await s.close();
    await g.close();
    await z.close();
  }
});
