import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { writeReceipt } from "../src/core/receipts.ts";
import { startServer } from "../src/server/http.ts";
import { tasksRoute } from "../src/server/tasks-route.ts";
import { hasUndo, parseReceipts, proofLines } from "../ui/src/lib/receipts.ts";

const base = {
  task: "t-0000abcd",
  action: "task.report",
  askedBy: { kind: "human" as const },
  ran: { kind: "session", target: "session:s1" },
  claim: { summary: "<b>All tests pass</b>", report: "# Report" },
  proof: { files: [{ path: "src/a.ts", exists: true }, { path: "old.ts", exists: false }], commands: [{ command: "npm test", ok: false }], diff: { from: "a".repeat(40), to: "b".repeat(40) } },
  effect: "2 files edited",
  undo: "git restore -- 'src/a.ts'",
};

function get(port: number, p: string, method = "GET"): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" };
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => {
        let json: Record<string, unknown> = {};
        try { json = JSON.parse(out) as Record<string, unknown>; } catch { /* the guard's 405 is plain text */ }
        resolve({ status: res.statusCode ?? 0, json });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

test("receipt panel: the proof in a fixed order, each line with its mark (P3-062)", () => {
  assert.deepEqual(proofLines(base.proof), [
    { kind: "diff", text: "aaaaaaaaaaaa..bbbbbbbbbbbb", mark: "ok" },
    { kind: "file", text: "src/a.ts", mark: "ok" },
    { kind: "file", text: "old.ts", mark: "gone" },
    { kind: "command", text: "npm test", mark: "failed" },
  ]);
  assert.deepEqual(proofLines({ files: [], commands: [] }), []);
  assert.equal(hasUndo(base.undo), true);
  assert.equal(hasUndo("none"), false);
  assert.equal(hasUndo(" "), false);
});

test("receipt panel: broken receipts are dropped, the claim is kept as given", () => {
  const list = parseReceipts({ receipts: [{ ...base, id: "r1", at: "2026-12-15T10:00:00.000Z" }, { id: "r2" }, null, { ...base, id: "r3", at: "x", proof: { files: "no" } }] });
  assert.deepEqual(list.map((r) => r.id), ["r1"]);
  assert.equal(list[0]?.claim?.summary, "<b>All tests pass</b>");
  assert.deepEqual(parseReceipts({}), []);
});

test("receipts route: one task's receipts, newest first; GET only; a task id is needed", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-receipt-route-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [tasksRoute(home)] });
  try {
    const a = writeReceipt(home, base, new Date("2026-12-15T10:00:00Z"));
    writeReceipt(home, { ...base, task: "t-0000ffff" }, new Date("2026-12-15T10:30:00Z"));
    const b = writeReceipt(home, { ...base, effect: "later" }, new Date("2026-12-15T11:00:00Z"));
    const r = await get(s.port, "/api/tasks/receipts?task=t-0000abcd");
    assert.equal(r.status, 200);
    assert.deepEqual((r.json["receipts"] as { id: string }[]).map((x) => x.id), [b.id, a.id]);
    assert.deepEqual(parseReceipts(r.json).map((x) => x.effect), ["later", "2 files edited"]);
    assert.equal((await get(s.port, "/api/tasks/receipts")).status, 400);
    assert.equal((await get(s.port, "/api/tasks/receipts?task=..%2Fx")).status, 400);
    assert.equal((await get(s.port, "/api/tasks/receipts?task=t-0000abcd", "POST")).status, 405);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});
