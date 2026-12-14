import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { saveSettings } from "../src/core/local-model.ts";
import { saveUpload } from "../src/core/uploads.ts";
import { assistantRoute } from "../src/server/assistant-route.ts";
import { startServer } from "../src/server/http.ts";
import { call, PNG } from "./upload-helpers.ts";

async function withLocal(images: boolean, fn: (t: { home: string; post: (b: unknown) => Promise<{ status: number; body: string }>; bodies: string[] }) => Promise<void>): Promise<void> {
  const home = mkdtempSync(path.join(tmpdir(), "zen-upl-"));
  const bodies: string[] = [];
  const gw: Server = createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => {
      bodies.push(b);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: "ok" } }] }));
    });
  });
  await new Promise<void>((r) => gw.listen(0, "127.0.0.1", () => r()));
  const endpoint = `http://127.0.0.1:${(gw.address() as AddressInfo).port}/v1`;
  saveSettings(home, { enabled: true, endpoint, model: "m", images });
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home)] });
  const post = (b: unknown): Promise<{ status: number; body: string }> =>
    call(s.port, "POST", "/api/chat/local", { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" }, JSON.stringify(b));
  try {
    await fn({ home, post, bodies });
  } finally {
    await s.close();
    gw.closeAllConnections();
    await new Promise((r) => gw.close(r));
    rmSync(home, { recursive: true, force: true });
  }
}

test("local chat: a text file is inlined in the newest user turn, capped; unknown id is 400", async () => {
  await withLocal(false, async ({ home, post, bodies }) => {
    const t = saveUpload(home, "_local", "x.ts", Buffer.from("const a = 1;"));
    const big = saveUpload(home, "_local", "big.txt", Buffer.from("z".repeat(20000)));
    assert.equal((await post({ text: "hi", files: ["00000000-0000-4000-8000-000000000000"] })).status, 400);
    const r = await post({ text: "look", files: [t.id, big.id] });
    assert.equal(r.status, 200);
    assert.ok(r.body.includes('"files"'));
    const msgs = (JSON.parse(bodies[0]!) as { messages: { content: string }[] }).messages;
    const last = msgs.at(-1)!.content;
    assert.ok(last.startsWith('look\n\n<file name="x.ts">\nconst a = 1;\n</file>'));
    assert.ok(last.includes("[truncated]"));
    assert.ok(last.length <= 24000);
    // the next turn keeps the earlier one as plain text, without the file body
    await post({ text: "again" });
    const second = (JSON.parse(bodies[1]!) as { messages: { content: string }[] }).messages;
    assert.equal(second[1]!.content, "look");
  });
});

test("local chat: PDF refused, image refused when images are off", async () => {
  await withLocal(false, async ({ home, post, bodies }) => {
    const pdf = saveUpload(home, "_local", "a.pdf", Buffer.from("%PDF-1.4"));
    const img = saveUpload(home, "_local", "a.png", PNG);
    const a = await post({ text: "x", files: [pdf.id] });
    assert.equal(a.status, 400);
    assert.match(a.body, /PDF files cannot be sent to the local model; use a Claude session/);
    const b = await post({ text: "x", files: [img.id] });
    assert.equal(b.status, 400);
    assert.match(b.body, /not set to accept images/);
    assert.equal(bodies.length, 0);
  });
});

test("local chat: images go as image_url parts when the setting is on", async () => {
  await withLocal(true, async ({ home, post, bodies }) => {
    const img = saveUpload(home, "_local", "a.png", PNG);
    assert.equal((await post({ text: "what is this", files: [img.id] })).status, 200);
    const last = (JSON.parse(bodies[0]!) as { messages: { content: unknown }[] }).messages.at(-1)!.content as { type: string; text?: string; image_url?: { url: string } }[];
    assert.deepEqual(last[0], { type: "text", text: "what is this" });
    assert.equal(last[1]!.type, "image_url");
    assert.equal(last[1]!.image_url!.url, `data:image/png;base64,${PNG.toString("base64")}`);
  });
});
