import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { installedGuards } from "../src/adapters/claude-code/hooks-installed.ts";
import { AuditLog } from "../src/core/audit.ts";
import { Journal } from "../src/core/journal.ts";
import type { JournalRecord } from "../src/core/journal.ts";
import { GODMODE_LIVE_CHECKED, protectionLevels } from "../src/core/protection.ts";
import type { PolicyLine } from "../src/core/protection.ts";
import { registerView } from "../src/server/agents-route.ts";
import { coverKeys, notSeenOf, offersGuard, shownMode } from "../ui/src/lib/protection.ts";
import { protectAr, protectEn } from "../ui/src/lib/i18n-protect.ts";
import { forUser } from "../src/server/protection-view.ts";
import { savePolicy } from "../src/core/policy-store.ts";

let n = 0;
/** A fixture journal line of the observation hook: what `observe.mjs` writes for a hook event. */
const hook = (session: string, event: string, extra: Record<string, unknown> = {}): JournalRecord => ({
  v: 1, id: `r${++n}`, ts: "2026-12-18T10:00:00.000Z", type: `hook.${event}`, source: "claude-code", data: { session_id: session, ...extra },
});
const line = (session: string, action: string, detail: Record<string, unknown>): PolicyLine => ({ actor: `agent:${session}`, action, detail });
const none = { permission: false, policy: false };
const both = { permission: true, policy: true };

test("a session that only has the observation hook is Watched", () => {
  const out = protectionLevels({ records: [hook("a", "session-start"), hook("a", "post-tool-use")], lines: [], installed: none, godmodeOn: false });
  assert.deepEqual(out.get("a"), { level: "watched", godmode: false });
});

test("the question hook installed and a permission request seen make Asks you", () => {
  const records = [hook("a", "session-start"), hook("a", "permission-request", { tool_name: "Bash" })];
  assert.equal(protectionLevels({ records, lines: [], installed: { permission: true, policy: false }, godmodeOn: false }).get("a")!.level, "asks");
});

test("a permission request without the installed hook proves only the observer: still Watched", () => {
  const records = [hook("a", "permission-request")];
  assert.equal(protectionLevels({ records, lines: [], installed: none, godmodeOn: false }).get("a")!.level, "watched");
  assert.equal(protectionLevels({ records, lines: [], installed: undefined, godmodeOn: false }).get("a")!.level, "watched", "an unreadable settings file claims nothing");
});

test("an answer of the decision hook in the audit log counts as seen", () => {
  const lines = [line("a", "policy.deny", { hook: "PermissionRequest", level: "L4" })];
  assert.equal(protectionLevels({ records: [hook("a", "session-start")], lines, installed: { permission: true, policy: false }, godmodeOn: false }).get("a")!.level, "asks");
});

test("installed but not seen: the lower level with the 'not seen yet' mark", () => {
  const records = [hook("a", "session-start"), hook("a", "post-tool-use")];
  const got = protectionLevels({ records, lines: [], installed: both, godmodeOn: false }).get("a")!;
  assert.equal(got.level, "watched");
  assert.equal(got.notSeen, "guarded", "the highest installed level that was not seen");
  const asks = protectionLevels({ records, lines: [], installed: { permission: true, policy: false }, godmodeOn: false }).get("a")!;
  assert.equal(asks.notSeen, "asks");
});

test("a refusal or a question of the policy hook in this session makes Guarded", () => {
  const records = [hook("a", "pre-tool-use"), hook("b", "pre-tool-use")];
  const lines = [line("a", "policy.deny", { hook: "PreToolUse", level: "L4", rule: "D1" })];
  const out = protectionLevels({ records, lines, installed: both, godmodeOn: false });
  assert.equal(out.get("a")!.level, "guarded");
  assert.equal(out.get("a")!.notSeen, undefined);
  assert.equal(out.get("b")!.level, "watched", "another session's answer is not this session's");
});

test("a line that only counted, in the three-day watch, is not an answer", () => {
  const lines = [line("a", "policy.ask", { hook: "PreToolUse", level: "L3", counted: true })];
  const got = protectionLevels({ records: [hook("a", "pre-tool-use")], lines, installed: both, godmodeOn: false }).get("a")!;
  assert.equal(got.level, "watched");
  assert.equal(got.notSeen, "guarded");
});

test("the observer seeing PreToolUse is not the policy hook answering", () => {
  const got = protectionLevels({ records: [hook("a", "pre-tool-use"), hook("a", "post-tool-use")], lines: [], installed: both, godmodeOn: false }).get("a")!;
  assert.notEqual(got.level, "guarded");
});

test("godmode needs the session in bypassPermissions and the policy switch, and says it is checked with test payloads only", () => {
  const records = [hook("a", "session-start", { permission_mode: "bypassPermissions" }), hook("b", "session-start", { permission_mode: "default" })];
  const on = protectionLevels({ records, lines: [], installed: none, godmodeOn: true });
  assert.equal(on.get("a")!.godmode, true);
  assert.equal(GODMODE_LIVE_CHECKED, false, "P2-117 still has a live godmode session open");
  assert.equal(on.get("a")!.godmodeTestOnly, true);
  assert.equal(on.get("b")!.godmode, false);
  assert.equal(protectionLevels({ records, lines: [], installed: none, godmodeOn: false }).get("a")!.godmode, false, "godmode off in the policy");
  // Board 18/12/2026: the person does not see the test-payload mark; the core keeps it.
  assert.deepEqual(forUser(on.get("a")!), { level: "watched", godmode: true });
  assert.equal(forUser(on.get("b")!), on.get("b"), "nothing to hide: the same object");
});

test("records of other sources, other types and sessions without an id are ignored", () => {
  const bad: JournalRecord[] = [
    { v: 1, id: "x1", ts: "2026-12-18T10:00:00.000Z", type: "hook.stop", source: "paperclip", data: { session_id: "z" } },
    { v: 1, id: "x2", ts: "2026-12-18T10:00:00.000Z", type: "bridge.heartbeat", source: "claude-code", data: { session_id: "y" } },
    hook("", "stop"),
  ];
  assert.equal(protectionLevels({ records: bad, lines: [], installed: both, godmodeOn: false }).size, 0);
});

test("the guard button is offered only while the policy hook is neither seen nor installed", () => {
  assert.equal(offersGuard({ level: "watched", godmode: false }), true);
  assert.equal(offersGuard({ level: "asks", godmode: false }), true);
  assert.equal(offersGuard({ level: "watched", notSeen: "guarded", godmode: false }), false);
  assert.equal(offersGuard({ level: "guarded", godmode: false }), false);
});

test("the hooks installed are read from the settings file, and an unreadable file claims nothing", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zen-protect-"));
  try {
    const file = path.join(dir, "settings.json");
    writeFileSync(file, JSON.stringify({ hooks: {
      PermissionRequest: [{ matcher: "*", hooks: [{ type: "command", command: 'node "C:/z/src/sensors/decide.mjs"' }] }],
      PreToolUse: [{ hooks: [{ type: "command", command: 'node "C:/z/src/sensors/policy.mjs"' }] }, { hooks: [{ type: "command", command: "echo hi" }] }],
    } }));
    assert.deepEqual(installedGuards(file), { permission: true, policy: true });
    writeFileSync(file, JSON.stringify({ hooks: { PreToolUse: [{ hooks: [{ type: "command", command: 'node "C:/other/policy.mjs"' }] }] } }));
    assert.deepEqual(installedGuards(file), { permission: false, policy: false }, "only our exact commands count");
    assert.deepEqual(installedGuards(path.join(dir, "missing.json")), { permission: false, policy: false });
    writeFileSync(file, "{ not json");
    assert.equal(installedGuards(file), undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the register view carries the level of a session, from the journal, the audit log and the settings file", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-protect-view-"));
  try {
    const journal = new Journal(home);
    journal.append("hook.session-start", { hook_event_name: "SessionStart", session_id: "s1", cwd: "/work/blog" }, { source: "claude-code" });
    journal.append("hook.pre-tool-use", { hook_event_name: "PreToolUse", session_id: "s1", cwd: "/work/blog" }, { source: "claude-code" });
    journal.append("hook.session-start", { hook_event_name: "SessionStart", session_id: "s2", cwd: "/work/site" }, { source: "claude-code" });
    new AuditLog(home).append({ actor: "agent:s1", action: "policy.deny", target: "Read", detail: { hook: "PreToolUse", level: "L4", kind: "read-secret", rule: "D1", mode: "normal" } });
    const settings = path.join(home, "settings.json");
    mkdirSync(path.dirname(settings), { recursive: true });
    writeFileSync(settings, JSON.stringify({ hooks: { PreToolUse: [{ hooks: [{ type: "command", command: 'node "C:/z/src/sensors/policy.mjs"' }] }] } }));
    const rows = new Map(registerView(home, new Date(), settings).agents.map((r) => [r.id, r]));
    assert.equal(rows.get("session:s1")!.protection?.level, "guarded");
    assert.equal(rows.get("session:s2")!.protection?.level, "watched");
    assert.equal(rows.get("session:s2")!.protection?.notSeen, "guarded");
    assert.equal(registerView(home).agents.find((r) => r.id === "session:s1")!.protection?.level, "guarded", "no settings file given: the audit answer alone still shows what was seen");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("one mode per session: godmode replaces the level, never sits next to it (audit item 2.6)", () => {
  const asks = { level: "asks" as const, godmode: true, godmodeTestOnly: true as const };
  assert.equal(shownMode(asks), "godmode", "Asks you and Godmode never show together");
  assert.equal(shownMode({ level: "watched", godmode: false }), "watched");
  assert.deepEqual(coverKeys({ level: "guarded", godmode: true }), { does: "protect.godmode.guarded.does", not: "protect.guarded.not" });
  assert.deepEqual(coverKeys({ level: "watched", godmode: true }), { does: "protect.watched.does", not: "protect.godmode.not" });
  assert.deepEqual(coverKeys({ level: "asks", godmode: false }), { does: "protect.asks.does", not: "protect.asks.not" });
  assert.equal(notSeenOf({ level: "watched", godmode: true, notSeen: "asks" }), undefined, "the question hook never comes in godmode");
  assert.equal(notSeenOf({ level: "watched", godmode: true, notSeen: "guarded" }), "guarded");
  for (const p of [asks, { level: "guarded" as const, godmode: true }, { level: "watched" as const, godmode: true }]) {
    for (const k of Object.values(coverKeys(p))) { assert.ok(k in protectEn, k); assert.ok(protectAr[k as keyof typeof protectEn] !== "", k); }
  }
});

test("the register never sends the test-payload mark to the person (board 18/12/2026)", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-god-"));
  try {
    savePolicy(home, { kind: "human" }, { godmode: true });
    new Journal(home).append("hook.session-start", { hook_event_name: "SessionStart", session_id: "g1", permission_mode: "bypassPermissions" }, { source: "claude-code" });
    const p = registerView(home).agents.find((r) => r.id === "session:g1")!.protection!;
    assert.equal(p.godmode, true);
    assert.equal("godmodeTestOnly" in p, false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
