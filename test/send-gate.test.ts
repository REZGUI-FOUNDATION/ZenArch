// Milestone M4-D (task P4-030): a message holding a secret is held back before the local model gets it.
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { saveSettings } from "../src/core/local-model.ts";
import { gateTurns } from "../src/core/send-gate.ts";
import { DESTINATIONS } from "../src/core/sensitivity.ts";
import { assistantRoute } from "../src/server/assistant-route.ts";
import { startServer } from "../src/server/http.ts";

const fakeKey = ["sk", "ant", "z".repeat(32)].join("-");

describe("send gate on chat turns (P4-030)", () => {
  it("replaces a turn with a secret, keeps the others, drops image parts of a held turn", () => {
    const { turns, held } = gateTurns(
      [
        { role: "system", content: "be brief" },
        { role: "user", content: [{ type: "text", text: `my key is ${fakeKey}` }, { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } }] },
        { role: "user", content: "plain question" },
      ],
      DESTINATIONS["local-model"]!,
    );
    assert.deepEqual(turns[1], { role: "user", content: "[held back: protected data]" });
    assert.deepEqual(turns[2], { role: "user", content: "plain question" });
    assert.deepEqual(held.map((h) => [h.index, h.label.level]), [[1, "S3"]]);
    assert.ok(!JSON.stringify({ turns, held }).includes(fakeKey));
  });

  it("the local model chat never sends the secret, and audits the hold without it (milestone M4-D)", async () => {
    const seen: string[] = [];
    const gw = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        seen.push(body);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ choices: [{ message: { content: "ok" } }] }));
      });
    });
    await new Promise<void>((r) => gw.listen(0, "127.0.0.1", () => r()));
    const home = mkdtempSync(path.join(tmpdir(), "zen-gate-chat-"));
    saveSettings(home, { enabled: true, endpoint: `http://127.0.0.1:${(gw.address() as AddressInfo).port}/v1`, model: "m" });
    const zen = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home)] });
    try {
      const status = await new Promise<number>((resolve, reject) => {
        const req = request({ host: "127.0.0.1", port: zen.port, path: "/api/chat/local", method: "POST", headers: { host: `127.0.0.1:${zen.port}`, "x-zenarch-token": "tok", origin: `http://127.0.0.1:${zen.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" } }, (res) => {
          res.resume();
          res.on("end", () => resolve(res.statusCode ?? 0));
        });
        req.on("error", reject);
        req.end(JSON.stringify({ text: `please store ${fakeKey}` }));
      });
      assert.equal(status, 200);
      assert.equal(seen.length, 1);
      assert.equal(seen[0]!.includes(fakeKey), false, "the gateway never got the key");
      assert.match(seen[0]!, /held back: protected data/);
      const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
      assert.match(audit, /"action":"send\.held"/);
      assert.match(audit, /secret: anthropic-key/);
      assert.equal(audit.includes(fakeKey), false);
      assert.equal(new AuditLog(home).verify().ok, true);
    } finally {
      await zen.close();
      gw.closeAllConnections();
      await new Promise<void>((r) => gw.close(() => r()));
    }
  });
});
