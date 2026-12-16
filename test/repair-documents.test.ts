// Task P6-098, the control documents: each fault is caused, then seen repaired, asked or rolled back. The attacks
// try to use a damaged file to loosen a protection.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { addApproval, readApprovals } from "../src/core/approvals-store.ts";
import { readAutonomy, readTrustedProjects, saveAutonomy, saveTrustedProjects } from "../src/core/autonomy-store.ts";
import { refreshBudgetStops, BudgetStopWatcher } from "../src/core/budget-stop.ts";
import { saveBudgets } from "../src/core/budget-store.ts";
import { readDoc, writeDoc } from "../src/core/control.ts";
import { isCut, keepCopies, keepCopy, readCopy } from "../src/core/control-copies.ts";
import { addDeny, readDeny } from "../src/core/deny-store.ts";
import { halt, readHalt, resume } from "../src/core/halt.ts";
import { Journal } from "../src/core/journal.ts";
import { readPolicy, savePolicy } from "../src/core/policy-store.ts";
import { readQuiet, setQuiet } from "../src/core/quiet-hours.ts";
import { Health } from "../src/core/repair/check.ts";
import { checkContext } from "../src/core/repair/checks.ts";
import { HARMLESS_DOCS, isStrict } from "../src/core/repair/documents.ts";
import { RepairEngine } from "../src/core/repair/engine.ts";
import { foldIncidents } from "../src/core/repair/incident.ts";
import { SAFE_REPAIRS } from "../src/core/repair/levels.ts";
import { REMEDIES } from "../src/core/repair/remedies.ts";
import { STEP_FUNCTIONS } from "../src/core/repair/steps.ts";
import { saveRepairOutside } from "../src/core/repair/setting.ts";
import { auditSecretsWritten } from "../src/core/secrets-audit.ts";
import { loadPolicySettings } from "../src/sensors/policy-settings.mjs";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const HUMAN = { kind: "human" } as const;

function setup() {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-documents-"));
  dirs.push(home);
  const ctx = checkContext(home, { settingsFile: path.join(home, "none.json"), freeBytes: async () => 1e12 });
  const engine = new RepairEngine(ctx, new Health(ctx), { confirmMs: 0 });
  const file = (doc: string) => path.join(home, "control", `${doc}.json`);
  const text = (doc: string) => readFileSync(file(doc), "utf8");
  /** Cut the document as a write that stopped would. */
  const cut = (doc: string, keep = 0.6) => {
    const t = text(doc);
    writeFileSync(file(doc), t.slice(0, Math.floor(t.length * keep)));
    return text(doc);
  };
  const aside = (doc: string) => {
    try {
      return readdirSync(path.join(home, "control", "damaged")).filter((n) => n.startsWith(`${doc}-2`)).map((n) => readFileSync(path.join(home, "control", "damaged", n), "utf8"));
    } catch {
      return [];
    }
  };
  const results = () => foldIncidents(new Journal(home).readAll().records).map((i) => `${i.part} ${i.remedy} ${i.result}`);
  const round = () => engine.round(["control"]);
  const part = (doc: string) => engine.state().find((p) => p.part === `control:${doc}`);
  return { home, ctx, engine, file, text, cut, aside, results, round, part };
}

describe("the last good copy (P6-098)", () => {
  it("follows each write, is made at start for a change by hand, and never for a damaged file", () => {
    const t = setup();
    writeDoc(t.home, "limits", { v: 1, a: 1 } as { v: number });
    writeDoc(t.home, "limits", { v: 1, a: 2 } as { v: number });
    assert.equal(readCopy(t.home, "limits")?.text, t.text("limits"));
    writeFileSync(t.file("limits"), '{"v":1,"a":3}');
    assert.equal(keepCopies(t.home), 1);
    assert.deepEqual(readCopy(t.home, "limits")?.value, { v: 1, a: 3 });
    t.cut("limits");
    assert.equal(keepCopies(t.home), 0);
    assert.deepEqual(readCopy(t.home, "limits")?.value, { v: 1, a: 3 });
    assert.equal(keepCopies(path.join(t.home, "nowhere")), 0);
  });

  it("a cut is the beginning of the copy; an empty file, a typo or an addition is not", () => {
    const copy = '{\n  "v": 1,\n  "a": 2\n}\n';
    for (const yes of [copy.slice(0, 9), `${copy.slice(0, 9)}\0\0\0`, copy.slice(0, -2)]) assert.equal(isCut(yes, copy), true);
    for (const no of ["", "\0\0", copy, `${copy}x`, '{\n  "v": 1,\n  "a": 3']) assert.equal(isCut(no, copy), false);
  });
});

describe("ZenArch's own documents are made again (P6-098)", () => {
  it("budget-stops: moved aside, and the running watcher writes the stops again", async () => {
    const t = setup();
    const now = new Date();
    saveBudgets(t.home, HUMAN, [{ metric: "tool-calls", limit: 1, action: "stop" }]);
    for (let i = 0; i < 3; i++) new Journal(t.home).append("hook.pre-tool-use", { session_id: "s1", tool_name: "Bash" }, { at: now });
    const watcher = new BudgetStopWatcher(t.home);
    const stops = watcher.refresh(now, () => undefined);
    assert.equal(Object.keys(stops).length, 1, "the test causes a stop");
    const damaged = t.cut("budget-stops");
    await t.round();
    assert.deepEqual(t.results(), ["control:budget-stops stops-again repaired"]);
    assert.deepEqual(t.aside("budget-stops"), [damaged]);
    watcher.refresh(new Date(now.getTime() + 10_000), () => assert.fail("an old stop is not a new one"));
    assert.deepEqual((readDoc(t.home, "budget-stops") as { stops: unknown }).stops, stops);
    assert.deepEqual(refreshBudgetStops(t.home, now, () => undefined), stops);
  });

  it("secrets-audited: built again from the audit log, so nothing is audited twice", async () => {
    const t = setup();
    const now = new Date();
    const log = new AuditLog(t.home);
    const audit = (e: { action: string; target?: string; detail?: unknown }) => void log.append({ actor: "zenarch", ...e });
    new Journal(t.home).append("secret.written", { session_id: "s", file_path: "/a/b.env", kinds: ["x"] }, { at: now });
    assert.equal(auditSecretsWritten(t.home, now, audit), 1);
    t.cut("secrets-audited");
    await t.round();
    assert.deepEqual(t.results(), ["control:secrets-audited audited-again repaired"]);
    assert.equal(auditSecretsWritten(t.home, new Date(), audit), 0);
  });
});

describe("a damaged policy document is never repaired into something looser (P6-098)", () => {
  it("halt: stays stopped, and the human can resume again", async () => {
    const t = setup();
    halt(t.home, HUMAN);
    resume(t.home, HUMAN); // the last good copy says NOT stopped
    t.cut("halt");
    assert.equal(readHalt(t.home).halted, true);
    await t.round();
    assert.deepEqual(t.results(), ["control:halt halt-stopped repaired"]);
    assert.equal(readHalt(t.home).halted, true, "never back to the copy");
    assert.equal(readHalt(t.home).damaged, undefined);
    assert.equal(resume(t.home, HUMAN).halted, false);
  });

  it("policy: godmode off, also when the copy had it on; that the human turned it on is kept", async () => {
    const t = setup();
    savePolicy(t.home, HUMAN, { state: "on", godmode: true });
    t.cut("policy");
    await t.round();
    assert.deepEqual(t.results(), ["control:policy policy-strict repaired"]);
    const p = readPolicy(t.home);
    assert.deepEqual([p.state, p.godmode], ["on", false]);
    const u = setup();
    savePolicy(u.home, HUMAN, { godmode: true });
    rmSync(path.join(u.home, "control", "last-good"), { recursive: true });
    u.cut("policy");
    await u.round();
    assert.deepEqual([readPolicy(u.home).state, readPolicy(u.home).godmode], ["watching", false]);
  });

  it("autonomy: rules that deny or ask come back, no allow and no trust; the damaged file is kept", async () => {
    const t = setup();
    saveAutonomy(t.home, HUMAN, [{ kind: "run-shell", decision: "allow" }, { kind: "fetch-web", decision: "deny" }, { kind: "git-push", project: "p", decision: "ask" }]);
    saveTrustedProjects(t.home, HUMAN, ["p"]);
    const had = t.text("autonomy");
    const damaged = t.cut("autonomy");
    await t.round();
    assert.deepEqual(t.results(), ["control:autonomy autonomy-strict repaired"]);
    assert.deepEqual(readAutonomy(t.home).map((r) => `${r.kind} ${r.decision}`), ["fetch-web deny", "git-push ask"]);
    assert.deepEqual(readTrustedProjects(t.home), []);
    keepCopies(t.home); // a restart makes the strict version the last good copy
    assert.deepEqual(t.aside("autonomy").sort(), [damaged, had].sort(), "the damaged file and all the rules the human had");
  });

  it("autonomy with no copy: nothing can be proven, so nothing changes and the human is told", async () => {
    const t = setup();
    saveAutonomy(t.home, HUMAN, [{ kind: "fetch-web", decision: "deny" }]);
    rmSync(path.join(t.home, "control", "last-good"), { recursive: true });
    const damaged = t.cut("autonomy");
    await t.round();
    assert.deepEqual(t.results(), ["control:autonomy document-tell told"]);
    assert.equal(t.text("autonomy"), damaged);
  });

  it("approvals: none is remembered", async () => {
    const t = setup();
    addApproval(t.home, HUMAN, { tool: "Bash", input: { command: "npm test" }, cwd: "/w/p" });
    t.cut("approvals");
    await t.round();
    assert.deepEqual(t.results(), ["control:approvals approvals-none repaired"]);
    assert.deepEqual(readApprovals(t.home), []);
  });

  it("deny: asks, also with both switches for level 3 on; only the human's yes puts the copy back", async () => {
    const t = setup();
    addDeny(t.home, HUMAN, { text: "rm" });
    savePolicy(t.home, HUMAN, { godmode: true });
    saveRepairOutside(t.home, HUMAN, "godmode");
    const damaged = t.cut("deny");
    await t.round();
    // While it is damaged the engine refuses first; the repair must still reach the human as a question.
    assert.equal(t.text("deny"), damaged);
    assert.deepEqual(loadPolicySettings(t.home).damaged, ["deny"]);
    assert.equal(t.part("deny")?.repair, "waiting");
    assert.equal(await t.engine.answer("control:deny", "document-restore", true, HUMAN), "repaired");
    assert.deepEqual(readDeny(t.home).map((e) => e.text), ["rm"]);
    assert.deepEqual(t.aside("deny"), [damaged]);
  });

  it("attack: a planted copy cannot loosen a policy document", async () => {
    const t = setup();
    saveAutonomy(t.home, HUMAN, [{ kind: "fetch-web", decision: "deny" }]);
    savePolicy(t.home, HUMAN, { godmode: false });
    halt(t.home, HUMAN);
    resume(t.home, HUMAN);
    keepCopy(t.home, "autonomy", JSON.stringify({ v: 1, rules: [{ kind: "run-shell", decision: "allow" }, { kind: "spend", decision: "allow" }], trustedProjects: ["x"] }));
    keepCopy(t.home, "policy", JSON.stringify({ v: 1, state: "on", godmode: true }));
    keepCopy(t.home, "halt", JSON.stringify({ v: 1, halted: false }));
    for (const doc of ["autonomy", "policy"]) t.cut(doc);
    await t.round();
    assert.deepEqual([readAutonomy(t.home), readTrustedProjects(t.home), readPolicy(t.home).godmode], [[], [], false]);
    t.cut("halt");
    await t.round();
    assert.equal(readHalt(t.home).halted, true);
  });

  it("the proof itself: only strict values pass, and an unknown field fails", () => {
    const good: [string, unknown][] = [["halt", { v: 1, halted: true }], ["policy", { v: 1, state: "on", godmode: false }], ["approvals", { v: 1, approvals: [] }], ["autonomy", { v: 1, rules: [{ kind: "read", decision: "ask" }] }]];
    const bad: [string, unknown][] = [
      ["halt", { v: 1, halted: false }], ["halt", { v: 1 }], ["policy", { v: 1, state: "on", godmode: true }], ["policy", { v: 1, state: "off", godmode: false }], ["approvals", { v: 1, approvals: [{}] }],
      ["autonomy", { v: 1, rules: [{ kind: "read", decision: "allow" }] }], ["autonomy", { v: 1, rules: [{}] }], ["autonomy", { v: 1, rules: [], trustedProjects: [] }], ["autonomy", { v: 1, rules: [], trustedFolders: ["/"] }], ["deny", { v: 1, entries: [] }], ["phone", { v: 1 }], ["halt", null],
    ];
    for (const [doc, v] of good) assert.equal(isStrict(doc, v), true, doc);
    for (const [doc, v] of bad) assert.equal(isStrict(doc, v), false, `${doc} ${JSON.stringify(v)}`);
  });

  it("each step refuses a document that is not its own, and one that is sound again", async () => {
    const t = setup();
    addDeny(t.home, HUMAN, { text: "rm" });
    saveAutonomy(t.home, HUMAN, [{ kind: "fetch-web", decision: "deny" }]);
    setQuiet(t.home, HUMAN, { on: true, from: "22:00", to: "07:00", passes: "critical" });
    const before = ["deny", "autonomy", "quiet-hours"].map(t.text);
    const run = async (step: string, part: string) => STEP_FUNCTIONS[step]!({ ...t.ctx, part });
    for (const [step, part] of [["document.own", "control:deny"], ["document.safe", "control:deny"], ["document.uncut", "control:deny"], ["document.safe", "control:autonomy"], ["document.restore", "control:quiet-hours"], ["document.restore", "control:halt"], ["document.restore", "index"], ["document.restore", "control:../x"]] as const)
      await assert.rejects(run(step, part), `${step} ${part}`);
    assert.deepEqual(["deny", "autonomy", "quiet-hours"].map(t.text), before);
    assert.deepEqual(REMEDIES.filter((r) => r.id === "document-uncut").map((r) => r.part), HARMLESS_DOCS.map((d) => `control:${d}`));
    for (const [doc, s] of Object.entries(SAFE_REPAIRS)) assert.ok(REMEDIES.some((r) => r.part === `control:${doc}` && r.id === s.remedy && r.steps.join() === s.step), doc);
  });
});

describe("what the human set (P6-098)", () => {
  it("a harmless document that was cut comes back alone; one with a typo asks, so what was typed is not lost", async () => {
    const t = setup();
    setQuiet(t.home, HUMAN, { on: true, from: "22:00", to: "07:00", passes: "critical" });
    const good = readQuiet(t.home);
    const damaged = t.cut("quiet-hours");
    await t.round();
    assert.deepEqual(t.results(), ["control:quiet-hours document-uncut repaired"]);
    assert.deepEqual(readQuiet(t.home), good);
    assert.deepEqual(t.aside("quiet-hours"), [damaged]);
    writeFileSync(t.file("quiet-hours"), t.text("quiet-hours").replace("22:00", "20:00").replace(/\}\s*$/, ""));
    const typed = t.text("quiet-hours");
    await t.round();
    assert.equal(t.part("quiet-hours")?.waits?.remedy, "document-restore");
    assert.equal(t.text("quiet-hours"), typed);
  });

  it("any other document asks, even when it was only cut: it may open or protect something", async () => {
    const t = setup();
    writeDoc(t.home, "phone", { v: 1, on: true } as { v: number });
    const damaged = t.cut("phone");
    await t.round();
    assert.deepEqual([t.part("phone")?.waits?.remedy, t.text("phone")], ["document-restore", damaged]);
    await t.engine.answer("control:phone", "document-restore", false, HUMAN);
    await t.round();
    assert.equal(t.text("phone"), damaged, "a no is a no");
  });

  it("a copy of the wrong shape does not cure: the check says so and the damaged file is back", async () => {
    const t = setup();
    addDeny(t.home, HUMAN, { text: "rm" });
    keepCopy(t.home, "deny", '{"v":1,"entries":"none"}');
    const damaged = t.cut("deny");
    await t.round();
    await t.engine.answer("control:deny", "document-restore", true, HUMAN);
    assert.equal(t.text("deny"), damaged);
    assert.ok(t.results().includes("control:deny document-restore rolled-back"));
  });
});
