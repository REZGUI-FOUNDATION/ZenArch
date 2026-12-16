// Task P1-104: the card of "Connect Claude Code" reads the server's plan and says what to show. No DOM.
import assert from "node:assert/strict";
import { test } from "node:test";
import { groupChanges, parsePlan, postConnect } from "../ui/src/lib/connect-claude.ts";
import { connectAr, connectEn } from "../ui/src/lib/i18n-connect.ts";

const id = "a".repeat(64);

test("parsePlan: plan, connected and unreadable parse; a wrong shape is refused, never read as connected", () => {
  assert.equal(parsePlan({ state: "plan", file: "/x/settings.json", changes: ["add Stop observer hook"], planId: id, undo: { available: false, reason: "there is nothing to undo" } })?.state, "plan");
  assert.deepEqual(parsePlan({ state: "connected", undo: { available: true, mode: "restore", id } }), { state: "connected", undo: { available: true, mode: "restore", id } });
  assert.deepEqual(parsePlan({ state: "unreadable", reason: "not valid JSON, so it is left alone" }), { state: "unreadable", reason: "not valid JSON, so it is left alone" });
  for (const bad of [null, [], {}, { state: "connected-ish" }, { state: "plan", file: "f", changes: [1], planId: id }, { state: "plan", file: "f", changes: [], planId: "short" }]) assert.equal(parsePlan(bad), undefined);
  const odd = parsePlan({ state: "connected", undo: { available: true, mode: "restore", id: "../x" } });
  assert.equal(odd?.state === "connected" && odd.undo.available, false, "a bad undo id is not offered");
});

test("groupChanges: plain lines by kind, with a count", () => {
  const g = groupChanges(["add Stop observer hook", "add SessionEnd observer hook", "add PreToolUse lock hook", "add PermissionRequest decision hook", "set the ZenArch status line wrapper", "allow the cockpit chat reply tool (x) without a prompt", "something new"]);
  assert.deepEqual(g, [{ key: "observer", n: 2 }, { key: "lock", n: 1 }, { key: "decide", n: 1 }, { key: "status", n: 1 }, { key: "reply", n: 1 }, { key: "other", n: 1 }]);
  assert.deepEqual(groupChanges(["update Stop observer hook path", "update PreToolUse lock hook path", "update the ZenArch status line wrapper path"]), [{ key: "moved", n: 2 }, { key: "status", n: 1 }], "hooks of another folder are named, not hidden under other");
});

test("postConnect: ok after written or undone; a 409 carries the new plan; the undo reason is shown", async () => {
  const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
  assert.deepEqual(await postConnect("/api/connect-claude", id, reply(200, { written: true, backup: "settings.json.zenarch-backup-1" })), { ok: true, backup: "settings.json.zenarch-backup-1" });
  assert.deepEqual(await postConnect("/api/connect-claude/undo", id, reply(200, { undone: true })), { ok: true });
  assert.deepEqual(await postConnect("/api/connect-claude", id, reply(200, { ok: true })), { ok: false, why: "HTTP 200" }, "only the server's word counts");
  const stale = await postConnect("/api/connect-claude", id, reply(409, { error: "changed", plan: { state: "unreadable", reason: "r" } }));
  assert.equal(!stale.ok && stale.plan?.state, "unreadable");
  assert.deepEqual(await postConnect("/api/connect-claude/undo", id, reply(409, { error: "no", undo: { available: false, reason: "the file changed" } })), { ok: false, why: "the file changed" });
  assert.deepEqual(await postConnect("/api/connect-claude", id, (async () => { throw new Error("down"); }) as typeof fetch), { ok: false, why: "" });
});

test("words: Arabic has every key and keeps the placeholders", () => {
  for (const k of Object.keys(connectEn) as (keyof typeof connectEn)[]) {
    assert.ok(connectAr[k] !== "");
    assert.deepEqual(connectAr[k].match(/\{\w+\}/g)?.sort() ?? [], connectEn[k].match(/\{\w+\}/g)?.sort() ?? [], k);
  }
});
