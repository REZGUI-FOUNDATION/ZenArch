// Task P6-043: outgoing webhooks to destinations the human adds, as actions through the policy and the send gate.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { addHookTarget, listHookTargets, removeHookTarget, sendWebhook, targetUrlProblem } from "../src/core/hook-targets.ts";

const human = { kind: "human" } as const;
const at = (min: number) => new Date(Date.UTC(2026, 11, 15, 12, min));
const fakeKey = ["sk", "ant", "z".repeat(32)].join("-");
const home = () => mkdtempSync(path.join(tmpdir(), "zenarch-hooks-out-"));
const audit = (h: string) =>
  readdirSync(path.join(h, "audit")).sort().flatMap((f) => readFileSync(path.join(h, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { action: string; detail: Record<string, unknown> }));

describe("webhook destinations (P6-043)", () => {
  it("takes https, or http on this PC, and never shows the URL back", () => {
    assert.equal(targetUrlProblem("https://hooks.example.com/abc"), undefined);
    assert.equal(targetUrlProblem("http://127.0.0.1:9000/x"), undefined);
    assert.match(targetUrlProblem("http://hooks.example.com/abc")!, /https/);
    assert.match(targetUrlProblem("https://u:p@hooks.example.com/")!, /user name/);
    assert.match(targetUrlProblem("ftp://x")!, /https/);
    const h = home();
    assert.throws(() => addHookTarget(h, { kind: "agent", id: "x" }, { name: "chat", url: "https://hooks.example.com/secret-path" }, at(0)), /only the human/);
    const t = addHookTarget(h, human, { name: "chat", url: "https://hooks.example.com/secret-path" }, at(1));
    assert.deepEqual(listHookTargets(h), [{ id: t.id, name: "chat", host: "hooks.example.com", added: at(1).toISOString() }]);
    assert.ok(!JSON.stringify(audit(h)).includes("secret-path"));
    assert.ok(removeHookTarget(h, human, t.id, at(2)).removed);
  });

  it("sends the human's text once, holds a secret back, and keeps only status and size", async () => {
    const bodies: string[] = [];
    const server = createServer((req, res) => {
      let b = "";
      req.on("data", (c: Buffer) => (b += c.toString()));
      req.on("end", () => {
        bodies.push(b);
        res.writeHead(bodies.length === 3 ? 302 : 200, { location: "http://127.0.0.1:1/" }).end("reply not kept");
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const h = home();
    const t = addHookTarget(h, human, { name: "local", url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/in` }, at(0));
    try {
      assert.equal((await sendWebhook(h, { target: t.id, text: "build is green" }, human, at(1))).outcome, "done");
      assert.equal((await sendWebhook(h, { target: t.id, text: `key ${fakeKey}` }, human, at(2))).outcome, "done");
      assert.equal((await sendWebhook(h, { target: t.id, text: "x" }, human, at(3))).outcome, "failed", "a redirect is not followed");
      assert.equal((await sendWebhook(h, { target: t.id, text: "x" }, { kind: "agent", id: "session:a" }, at(4))).outcome, "asks");
      removeHookTarget(h, human, t.id, at(5));
      assert.equal((await sendWebhook(h, { target: t.id, text: "x" }, human, at(6))).outcome, "failed");
    } finally {
      server.close();
    }
    assert.deepEqual(bodies.slice(0, 2), ['{"text":"build is green"}', '{"text":"[held back: protected data]"}']);
    assert.equal(bodies.length, 3);
    const sent = audit(h).filter((e) => e.action === "webhook.sent");
    assert.deepEqual(sent.map((e) => e.detail["status"]), [200, 200, 302]);
    assert.ok(!JSON.stringify(audit(h)).includes(fakeKey));
    assert.ok(!JSON.stringify(audit(h)).includes("reply not kept"));
    assert.equal(audit(h).find((e) => e.action === "action.allow")!.detail["level"], "L2");
  });
});
