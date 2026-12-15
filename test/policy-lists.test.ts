// P2-114: the approvals route (list and remove, human only, audited) and the Settings lists' parsing and calls.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { addApproval } from "../src/core/approvals-store.ts";
import { approvalsRoute, APPROVALS_PATH } from "../src/server/approvals-route.ts";
import { startServer } from "../src/server/http.ts";
import { addDenyItem, parseApprovals, parseDeny, removeApprovalItem } from "../ui/src/lib/policy-lists.ts";

function call(port: number, method: string, body?: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" };
  if (body !== undefined) Object.assign(headers, { origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: APPROVALS_PATH, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out.startsWith("{") ? (JSON.parse(out) as Record<string, unknown>) : {} }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test("approvals route: lists, removes one, refuses a bad op or an unknown id, and audits the removal", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-approvals-route-"));
  const saved = addApproval(home, { kind: "human" }, { tool: "Bash", input: { command: "npm test" }, cwd: "/w/site" }, new Date(), "/u");
  const s = await startServer({ home, port: 0, token: "tok", routes: [approvalsRoute(home)] });
  try {
    const list = await call(s.port, "GET");
    assert.deepEqual(list.body["approvals"], [saved]);
    assert.equal((await call(s.port, "POST", { op: "add", id: saved.id })).status, 400);
    assert.equal((await call(s.port, "POST", { op: "remove", id: "ap-00000000" })).status, 400);
    assert.deepEqual((await call(s.port, "POST", { op: "remove", id: saved.id })).body, { approvals: [] });
    assert.equal((await call(s.port, "PUT")).status, 405);
  } finally {
    await s.close();
  }
  const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
  assert.match(audit, /"op":"remove"/);
  assert.doesNotMatch(audit, /npm test/, "no command text in the audit log");
});

test("policy lists: parsing drops bad rows; the calls send the right body and report the server's reason", async () => {
  assert.deepEqual(parseDeny({ entries: [{ text: "rm -rf" }, { tool: "Bash", text: "push" }, { text: "" }, 3] }), [{ text: "rm -rf" }, { tool: "Bash", text: "push" }]);
  assert.equal(parseDeny({}), undefined);
  assert.deepEqual(parseApprovals({ approvals: [{ id: "ap-1", project: "p", tool: "Bash", command: "ls", ts: "t" }, { id: "x" }] }), [{ id: "ap-1", project: "p", tool: "Bash", command: "ls", ts: "t" }]);
  const sent: unknown[] = [];
  const ok = (async (_u: string, init?: RequestInit) => { sent.push(JSON.parse(String(init?.body))); return new Response(JSON.stringify({ entries: [{ text: "x" }] })); }) as typeof fetch;
  assert.deepEqual(await addDenyItem("x", ok), { ok: true, value: [{ text: "x" }] });
  assert.deepEqual(sent, [{ op: "add", entry: { text: "x" } }]);
  const refused = (async () => new Response(JSON.stringify({ error: "that approval is no longer saved" }), { status: 400 })) as typeof fetch;
  assert.deepEqual(await removeApprovalItem("ap-1", refused), { ok: false, why: "that approval is no longer saved" });
  const offline = (async () => { throw new Error("down"); }) as typeof fetch;
  assert.deepEqual(await removeApprovalItem("ap-1", offline), { ok: false });
});
