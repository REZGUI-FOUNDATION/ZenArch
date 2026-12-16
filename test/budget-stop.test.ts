// Task P4-041: a session over a stop budget has its next request denied and audited; a budget only adds a refusal.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { readBudgets, saveBudgets } from "../src/core/budget-store.ts";
import { MAX_REASON, MAX_STOPS, refreshBudgetStops, STOPS_DOC } from "../src/core/budget-stop.ts";
import { Journal } from "../src/core/journal.ts";
import { evaluate } from "../src/sensors/policy-engine.mjs";
import { loadPolicySettings, MAX_STOPS_BYTES } from "../src/sensors/policy-settings.mjs";

const HOOK = path.resolve("src/sensors/policy.mjs");
const dirs: string[] = [];
const tempHome = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-budget-stop-"));
  dirs.push(dir);
  mkdirSync(path.join(dir, "control"));
  writeFileSync(path.join(dir, "control", "policy.json"), JSON.stringify({ v: 1, state: "on", godmode: true }));
  return dir;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const now = new Date(Date.UTC(2026, 11, 16, 10, 30));
function calls(home: string, session: string, n: number, cwd = "/w/site"): void {
  const journal = new Journal(home);
  journal.append("hook.session-start", { session_id: session, cwd }, { source: "claude-code", at: new Date(now.getTime() - 60_000) });
  for (let i = 0; i < n; i++) journal.append("hook.pre-tool-use", { session_id: session, cwd, tool_name: "Bash" }, { source: "claude-code", at: new Date(now.getTime() - 30_000 + i) });
}
const human = { kind: "human" as const, id: "board" };
const audits: { action: string; target?: string; detail?: unknown }[] = [];
const sink = (e: { action: string; target?: string; detail?: unknown }) => void audits.push(e);

const call = (session: string, tool: string, input: object, mode = "default") =>
  JSON.stringify({ session_id: session, cwd: "/w/site", hook_event_name: "PreToolUse", permission_mode: mode, tool_name: tool, tool_input: input });
const run = (home: string, input: string) => {
  const r = spawnSync(process.execPath, [HOOK], { input, env: { ...process.env, ZENARCH_HOME: home }, encoding: "utf8" });
  return r.stdout.trim() === "" ? undefined : (JSON.parse(r.stdout) as { hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string } });
};

describe("budget rules: only the human changes them", () => {
  it("saves, reads back, audits; a refusal for another source and for a bad rule", () => {
    const home = tempHome();
    assert.deepEqual(readBudgets(home), []);
    const rules = [{ project: "site", metric: "tool-calls", limit: 5, action: "stop" }];
    assert.deepEqual(saveBudgets(home, human, rules, now), rules);
    assert.deepEqual(readBudgets(home), rules);
    assert.throws(() => saveBudgets(home, { kind: "agent", id: "a" }, [], now), /changed by the human/);
    assert.throws(() => saveBudgets(home, human, [{ metric: "money", limit: 1, action: "stop" }], now), /invalid/);
    assert.throws(() => saveBudgets(home, human, [{ metric: "minutes", limit: 0, action: "stop" }], now), /invalid/);
    assert.deepEqual(readBudgets(home), rules, "nothing was written by the refusals");
    const log = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.match(log, /budgets\.change/);
    assert.match(log, /budgets\.refused/);
  });
});

describe("refreshBudgetStops", () => {
  it("writes the sessions over a stop budget, audits each new stop once, and lifts it when the rule goes", () => {
    const home = tempHome();
    calls(home, "s1", 6);
    calls(home, "s2", 2, "/w/other");
    saveBudgets(home, human, [{ project: "site", metric: "tool-calls", limit: 5, action: "stop" }, { metric: "tool-calls", limit: 1, action: "warn" }], now);
    audits.length = 0;
    const stops = refreshBudgetStops(home, now, sink);
    assert.deepEqual(Object.keys(stops), ["session:s1"]);
    assert.match(stops["session:s1"]!, /^budget reached: tool-calls 6 of 5 \(project site\)$/);
    assert.deepEqual(audits.map((a) => [a.action, a.target]), [["budget.stop", "session:s1"]]);
    refreshBudgetStops(home, now, sink);
    assert.equal(audits.length, 1, "audited once");
    saveBudgets(home, human, [], now);
    assert.deepEqual(refreshBudgetStops(home, now, sink), {});
    assert.deepEqual(JSON.parse(readFileSync(path.join(home, "control", `${STOPS_DOC}.json`), "utf8")).stops, {});
  });

  it("minutes and the shared 5-hour limit count too; no stop rule means no file", () => {
    const home = tempHome();
    calls(home, "s1", 1);
    assert.deepEqual(refreshBudgetStops(home, now, sink), {});
    assert.throws(() => statSync(path.join(home, "control", `${STOPS_DOC}.json`)));
    saveBudgets(home, human, [{ metric: "minutes", limit: 1, action: "stop" }], now);
    assert.deepEqual(Object.keys(refreshBudgetStops(home, now, sink)), ["session:s1"]);
    saveBudgets(home, human, [{ metric: "limit-5h-percent", limit: 90, action: "stop" }], now);
    assert.deepEqual(refreshBudgetStops(home, now, sink, 80), {});
    assert.deepEqual(Object.keys(refreshBudgetStops(home, now, sink, 95)), ["session:s1"]);
  });

  it("an agent rule names the session as the register does", () => {
    const home = tempHome();
    calls(home, "s1", 3);
    calls(home, "s2", 3);
    saveBudgets(home, human, [{ agent: "session:s2", metric: "tool-calls", limit: 2, action: "stop" }], now);
    assert.deepEqual(Object.keys(refreshBudgetStops(home, now, sink)), ["session:s2"]);
  });

  it("the file the hooks read stays small: a bounded number of short entries", () => {
    const home = tempHome();
    for (let i = 0; i < MAX_STOPS + 20; i++) calls(home, `s${i}`, 2, `/w/${"x".repeat(150)}`);
    saveBudgets(home, human, [{ metric: "tool-calls", limit: 1, action: "stop" }], now);
    const stops = refreshBudgetStops(home, now, sink);
    assert.equal(Object.keys(stops).length, MAX_STOPS);
    assert.ok(Object.values(stops).every((r) => r.length <= MAX_REASON));
    assert.ok(statSync(path.join(home, "control", `${STOPS_DOC}.json`)).size < MAX_STOPS_BYTES);
  });
});

describe("the engine and the hook refuse the next request of a stopped session", () => {
  const stops = { "session:s1": "budget reached: tool-calls 6 of 5" };
  const req = { source: "agent" as const, agent: "session:s1", project: "site", trusted: true, mode: "normal" as const, tool: "Read", input: { file_path: "a.ts" }, cwd: "/w/site", home: "/u" };

  it("denies with the rule budget and the reason; other sessions and no stops are unchanged", () => {
    const r = evaluate(req, { stops });
    assert.deepEqual([r.decision, r.rule], ["deny", "budget"]);
    assert.match(r.why, /budget reached: tool-calls 6 of 5/);
    assert.equal(evaluate({ ...req, agent: "session:s2" }, { stops }).decision, "allow");
    assert.equal(evaluate(req, {}).decision, "allow");
    assert.equal(evaluate({ ...req, agent: "s1" }, { stops }).decision, "deny", "a bare session id matches too");
  });

  it("only stricter: godmode and an allow rule do not lift it, and it never allows what was denied", () => {
    const allow = [{ kind: "read" as const, decision: "allow" as const }];
    assert.equal(evaluate({ ...req, mode: "godmode" }, { stops, autonomy: allow }).decision, "deny");
    const fixed = evaluate({ ...req, tool: "Bash", input: { command: "cat ~/.claude/.credentials.json" } }, { stops });
    assert.equal(fixed.level, "L4", "the fixed list still answers first");
    assert.equal(evaluate({ ...req, tool: "Bash", input: { command: "npm test" } }, { stops, halted: true }).rule, "halt");
  });

  it("the policy hook denies the stopped session in both modes, writes the inbox line, and spares the others", () => {
    const home = tempHome();
    writeFileSync(path.join(home, "control", `${STOPS_DOC}.json`), JSON.stringify({ v: 1, at: new Date().toISOString(), stops }));
    for (const mode of ["default", "bypassPermissions"]) {
      const r = run(home, call("s1", "Read", { file_path: "a.ts" }, mode));
      assert.equal(r?.hookSpecificOutput.permissionDecision, "deny");
      assert.match(r?.hookSpecificOutput.permissionDecisionReason ?? "", /budget reached/);
    }
    assert.match(readFileSync(path.join(home, "policy", "inbox.jsonl"), "utf8"), /"rule":"budget"/);
    assert.equal(run(home, call("s2", "Read", { file_path: "a.ts" })), undefined);
  });

  it("a too large or damaged stops file stops nobody and is named as damaged; a missing one is quiet", () => {
    const home = tempHome();
    assert.deepEqual(loadPolicySettings(home).settings.stops, {});
    assert.deepEqual(loadPolicySettings(home).damaged, []);
    const file = path.join(home, "control", `${STOPS_DOC}.json`);
    writeFileSync(file, "{ nope");
    assert.deepEqual([loadPolicySettings(home).settings.stops, loadPolicySettings(home).damaged], [{}, ["budget-stops"]]);
    writeFileSync(file, JSON.stringify({ v: 1, at: new Date().toISOString(), stops: { "session:s1": "x".repeat(MAX_STOPS_BYTES) } }));
    assert.deepEqual([loadPolicySettings(home).settings.stops, loadPolicySettings(home).damaged], [{}, ["budget-stops"]]);
  });
});
