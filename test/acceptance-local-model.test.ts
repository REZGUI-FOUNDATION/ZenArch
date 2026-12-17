// Local model chat acceptance (#132): no real gateway. A tiny OpenAI-compatible server written here plays
// the user's local gateway on 127.0.0.1. The flow is the one a friend follows: off by default, choose
// "local model", save endpoint and key, test the connection, pick a model, chat, read the conversation back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { serve } from "../src/server/serve.ts";
import { REPLY_LANGUAGE } from "../src/server/assistant-route.ts";

const KEY = ["accept", "local", "SECRET", "value"].join("-"); // built from parts: no literal for secret scanners
const MODEL = "fake/model-1";

// The fake gateway: GET /v1/models and a streaming POST /v1/chat/completions; it records what it received.
function fakeGateway() {
  const seen: { path: string; auth: string | undefined; body: string }[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c: Buffer) => (body += c.toString("utf8")));
    req.on("end", () => {
      seen.push({ path: req.url ?? "", auth: req.headers.authorization, body });
      if (req.headers.authorization !== `Bearer ${KEY}`) return void res.writeHead(401).end();
      if (req.method === "GET" && req.url === "/v1/models") {
        res.writeHead(200, { "content-type": "application/json" });
        return void res.end(JSON.stringify({ object: "list", data: [{ id: MODEL }, { id: "fake/model-0" }] }));
      }
      if (req.method === "POST" && req.url === "/v1/chat/completions") {
        res.writeHead(200, { "content-type": "text/event-stream" });
        for (const piece of ["Hello ", "from the ", "local model."]) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`);
        return void res.end("data: [DONE]\n\n");
      }
      res.writeHead(404).end();
    });
  });
  return { server, seen };
}

test("a friend with only a local gateway chooses it, tests it and chats in the cockpit", { timeout: 60000 }, async () => {
  const base = mkdtempSync(path.join(tmpdir(), "zen-accept-local-"));
  const home = path.join(base, "home");
  const projectsDir = path.join(base, "projects");
  mkdirSync(projectsDir);
  const gw = fakeGateway();
  await new Promise<void>((r) => gw.server.listen(0, "127.0.0.1", () => r()));
  const gwPort = (gw.server.address() as AddressInfo).port;
  const running = await serve({ home, port: 0, paperclip: false, projectsDir, uiDir: path.join(base, "none") });
  const origin = `http://127.0.0.1:${running.server.port}`;
  const bodies: string[] = [];
  try {
    const start = await fetch(running.server.startUrl, { redirect: "manual" });
    const cookie = start.headers.get("set-cookie")!.split(";")[0]!;
    const headers = { cookie, origin, "content-type": "application/json" };
    const get = async (p: string) => { const t = await (await fetch(`${origin}${p}`, { headers: { cookie } })).text(); bodies.push(t); return JSON.parse(t) as Record<string, unknown>; };
    const post = async (p: string, b: object) => { const r = await fetch(`${origin}${p}`, { method: "POST", headers, body: JSON.stringify(b) }); const t = await r.text(); bodies.push(t); return { status: r.status, text: t }; };

    // Off by default, nothing chosen, and the chat refuses.
    assert.deepEqual(await get("/api/assistant"), { local: { enabled: false, endpoint: "", model: "", images: false, keySet: false }, gateways: [], gatewayWatch: { watch: null, always: false } });
    assert.equal((await post("/api/chat/local", { text: "hi" })).status, 409);
    assert.equal(gw.seen.length, 0, "nothing reaches the gateway before the user turns it on");

    // Choose, test with the typed key (before saving), then save.
    await post("/api/assistant", { choice: "local" });
    const tested = JSON.parse((await post("/api/assistant/test", { endpoint: `http://127.0.0.1:${gwPort}`, key: KEY })).text) as { ok: boolean; models: string[] };
    assert.deepEqual(tested, { ok: true, models: ["fake/model-0", MODEL], routes: [], suggested: "fake/model-0" });
    const saved = await post("/api/assistant", { enabled: true, endpoint: `http://127.0.0.1:${gwPort}`, key: KEY, model: MODEL });
    assert.equal(saved.status, 200);
    assert.deepEqual(JSON.parse(saved.text), { choice: "local", local: { enabled: true, endpoint: `http://127.0.0.1:${gwPort}/v1`, model: MODEL, images: false, keySet: true }, gateways: [{ id: "default", name: `127.0.0.1:${gwPort}`, endpoint: `http://127.0.0.1:${gwPort}/v1`, images: false, keySet: true }], active: "default" });
    // A second test with no key typed uses the saved key for the saved endpoint.
    assert.equal(JSON.parse((await post("/api/assistant/test", {})).text).ok, true);

    // Chat: the reply streams back as NDJSON lines and is kept in the conversation.
    const chat = await post("/api/chat/local", { text: "Say hello" });
    assert.equal(chat.status, 200);
    const events = chat.text.trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
    assert.ok(events[0]!["message"], "the first line is the board's message");
    assert.equal(events.filter((e) => typeof e["delta"] === "string").map((e) => e["delta"]).join(""), "Hello from the local model.");
    assert.equal((events.at(-1)!["reply"] as { text: string }).text, "Hello from the local model.");
    const convo = await get("/api/chat/local");
    assert.deepEqual((convo["messages"] as { dir: string; text: string }[]).map((m) => [m.dir, m.text]), [["in", "Say hello"], ["out", "Hello from the local model."]]);
    const sent = JSON.parse(gw.seen.find((s) => s.path === "/v1/chat/completions")!.body) as { model: string; stream: boolean; messages: unknown[] };
    assert.equal(sent.model, MODEL);
    assert.equal(sent.stream, true);
    // P6-130: the system turn is the skill (core, language line, facts); the question is the last turn.
    const turns = sent.messages as { role: string; content: string }[];
    assert.deepEqual(turns.map((t) => t.role), ["system", "user"]);
    assert.ok(turns[0]!.content.includes(REPLY_LANGUAGE) && turns[0]!.content.includes("ZenArch assistant"));
    assert.equal(turns[1]!.content, "Say hello");

    // The key never leaves the home folder except toward the gateway.
    for (const b of bodies) assert.ok(!b.includes(KEY), "no response carries the key");
    const files = readdirSync(home, { recursive: true, withFileTypes: true }).filter((d) => d.isFile() && d.name !== "local-model.key");
    for (const f of files) assert.ok(!readFileSync(path.join(f.parentPath, f.name), "utf8").includes(KEY), `${f.name} has no key`);
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.match(audit, /chat\.local\.send/);
    assert.ok(!audit.includes("Say hello"), "the audit has no message text");
  } finally {
    await running.stop();
    await new Promise<void>((r) => gw.server.close(() => r()));
    rmSync(base, { recursive: true, force: true });
  }
});
