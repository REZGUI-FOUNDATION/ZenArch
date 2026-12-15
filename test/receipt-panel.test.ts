import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { writeReceipt } from "../src/core/receipts.ts";
import { startServer } from "../src/server/http.ts";
import { tasksRoute } from "../src/server/tasks-route.ts";
import { emptyProof, parseReceipts } from "../ui/src/lib/receipts.ts";

function get(port: number, p: string, method = "GET"): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers: { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" } }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out }));
    });
    req.on("error", reject);
    req.end();
  });
}

const input = (task: string, files: { path: string; exists: boolean }[]) => ({
  task, action: "task.report", askedBy: { kind: "agent", id: "lead-1" }, ran: { kind: "task.report", target: task },
  claim: { summary: "Fixed and tested", report: "# Done\nAll good" }, proof: { files, commands: [{ command: "npm test", ok: false }] }, effect: "1 file edited", undo: "git restore -- 'src/a.ts'",
});

test("GET /api/tasks/receipts gives one task's receipts, claim and proof apart; bad ids refused", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-receipt-panel-"));
  writeReceipt(home, input("t-0000000a", [{ path: "src/a.ts", exists: true }]), new Date("2026-12-15T10:00:00Z"));
  writeReceipt(home, input("t-0000000b", []), new Date("2026-12-15T11:00:00Z"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [tasksRoute(home)] });
  try {
    const ok = await get(s.port, "/api/tasks/receipts?task=t-0000000a");
    assert.equal(ok.status, 200);
    const list = parseReceipts(JSON.parse(ok.body));
    assert.equal(list.length, 1);
    assert.equal(list[0]?.claim?.summary, "Fixed and tested");
    assert.deepEqual(list[0]?.proof.files, [{ path: "src/a.ts", exists: true }]);
    assert.equal(list[0]?.proof.commands[0]?.ok, false, "a failed command stays failed");
    assert.equal((await get(s.port, "/api/tasks/receipts?task=../x")).status, 400);
    assert.equal((await get(s.port, "/api/tasks/receipts?task=t-0000000c")).body, '{"receipts":[]}');
    assert.equal((await get(s.port, "/api/tasks/receipts?task=t-0000000a", "POST")).status, 405);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("UI receipts: broken ones dropped, newest first, empty proof spotted", () => {
  const good = { id: "r-1", action: "a", proof: { files: [], commands: [] }, effect: "no change recorded", undo: "none", at: "2026-12-15T10:00:00Z" };
  const later = { ...good, id: "r-2", at: "2026-12-15T12:00:00Z", proof: { files: [{ path: "x", exists: false }], commands: [] } };
  const list = parseReceipts({ receipts: [good, { ...good, proof: { files: [{ path: 1 }], commands: [] } }, later, null, { ...good, claim: { report: "no summary" } }] });
  assert.deepEqual(list.map((r) => r.id), ["r-2", "r-1"]);
  assert.equal(emptyProof(list[1]!.proof), true);
  assert.equal(emptyProof(list[0]!.proof), false);
  assert.deepEqual(parseReceipts("nope"), []);
});
