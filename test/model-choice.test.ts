import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { listModels, MAX_MODELS } from "../src/core/local-model-client.ts";
import { candidates, chooseModel, routesOf } from "../src/core/model-choice.ts";
import { saveSettings } from "../src/core/local-model.ts";
import { assistantRoute } from "../src/server/assistant-route.ts";
import { startServer } from "../src/server/http.ts";
import { request } from "node:http";

test("routesOf: only the listed automatic routes, with their group", () => {
  assert.deepEqual(routesOf(["gpt-x", "auto", "auto:fast", "auto/coding", "fusion", "fusion:deep", "autonomous", "fusionx", "auto-x"]), [
    { id: "auto", group: "auto" }, { id: "auto:fast", group: "auto" }, { id: "auto/coding", group: "auto" },
    { id: "fusion", group: "fusion" }, { id: "fusion:deep", group: "fusion" },
  ]);
  assert.deepEqual(routesOf([]), []);
});

test("chooseModel: last if listed, else auto, else a preferred route, else the first chat model; never fusion", () => {
  assert.equal(chooseModel(["a", "auto", "z"], "z"), "z");
  assert.equal(chooseModel(["a", "auto", "z"], "gone"), "auto");
  assert.equal(chooseModel(["a", "auto:fast", "auto:smart"]), "auto:smart");
  assert.equal(chooseModel(["a", "auto/odd", "fusion"]), "auto/odd");
  assert.equal(chooseModel(["nomic-embed-text", "flux-1", "whisper-1", "tts-1", "bge-rerank", "omni-moderation", "llama3"]), "llama3");
  assert.equal(chooseModel(["fusion", "fusion:x", "text-embedding-3"]), undefined);
  assert.equal(chooseModel([]), undefined);
  assert.equal(chooseModel(["fusion", "m"], "fusion"), "fusion", "a fusion chosen before stays");
});

test("candidates: up to 3 in order, no duplicates", () => {
  assert.deepEqual(candidates(["m1", "m2", "auto", "auto:fast", "fusion"], "m2"), ["m2", "auto", "auto:fast"]);
  assert.deepEqual(candidates(["m1"]), ["m1"]);
  assert.deepEqual(candidates(["auto"], "auto"), ["auto"]);
});

async function gateway(handler: (url: string, res: import("node:http").ServerResponse) => void): Promise<{ url: string; close(): Promise<void> }> {
  const server = createServer((q, res) => handler(q.url ?? "", res));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}/v1`, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

test("listModels: routes first, then the rest sorted; 5000 long ids are not cut and routes survive a cap", async () => {
  const many = Array.from({ length: 5200 }, (_v, i) => ({ id: `model-${String(i).padStart(5, "0")}`, object: "model", owned_by: "x".repeat(120) }));
  const g = await gateway((_u, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ data: [...many, { id: "fusion" }, { id: "auto" }] }));
  });
  try {
    const ids = await listModels(g.url);
    assert.equal(MAX_MODELS, 5000);
    assert.equal(ids.length, 5000);
    assert.deepEqual(ids.slice(0, 2), ["auto", "fusion"]);
    assert.equal(ids[2], "model-00000");
  } finally {
    await g.close();
  }
});

function post(port: number, p: string, body: unknown): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method: "POST", headers: { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" } }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out }));
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}

test("routes: test answers routes and suggested; a chat with no model saved uses the suggestion", async () => {
  const chatModels: string[] = [];
  const server = createServer((q, res) => {
    let body = "";
    q.on("data", (c) => (body += c));
    q.on("end", () => {
      if (q.url?.endsWith("/models")) {
        res.writeHead(200, { "content-type": "application/json" });
        return res.end(JSON.stringify({ data: [{ id: "llama3" }, { id: "fusion" }, { id: "auto" }] }));
      }
      chatModels.push((JSON.parse(body) as { model: string }).model);
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: "ok" } }] })}\n\ndata: [DONE]\n\n`);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  const home = mkdtempSync(path.join(tmpdir(), "zen-auto-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home)] });
  try {
    saveSettings(home, { endpoint: url, enabled: true });
    const t = JSON.parse((await post(s.port, "/api/assistant/test", {})).body);
    assert.deepEqual(t, { ok: true, models: ["auto", "fusion", "llama3"], routes: [{ id: "auto", group: "auto" }, { id: "fusion", group: "fusion" }], suggested: "auto" });
    const r = await post(s.port, "/api/chat/local", { text: "hi" });
    assert.equal(r.status, 200);
    assert.match(r.body, /"reply"/);
    assert.deepEqual(chatModels, ["auto"]);
    saveSettings(home, { model: "llama3" });
    await post(s.port, "/api/chat/local", { text: "again" });
    assert.deepEqual(chatModels, ["auto", "llama3"], "a saved model is used as before");
  } finally {
    await s.close();
    server.closeAllConnections();
    server.close();
    rmSync(home, { recursive: true, force: true });
  }
});
