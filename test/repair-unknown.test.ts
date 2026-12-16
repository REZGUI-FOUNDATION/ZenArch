// Task P6-101: an unknown fault, the lead session, and what may come back. The lead is a fake: a link file that names
// this process, and a report through the same action the real tool uses. No agent and no model is ever started.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { readMessages, writeLink } from "../src/core/chat.ts";
import { endDelegation } from "../src/core/delegations.ts";
import { halt } from "../src/core/halt.ts";
import { setLeadMark } from "../src/core/leads.ts";
import { Health, ROUND_MS } from "../src/core/repair/check.ts";
import { checkContext } from "../src/core/repair/checks.ts";
import { RepairEngine } from "../src/core/repair/engine.ts";
import { IncidentHistory } from "../src/core/repair/history.ts";
import { learnedRemedies, loadLearned, proposalIn } from "../src/core/repair/learned.ts";
import { REMEDIES } from "../src/core/repair/remedies.ts";
import { AutoShare } from "../src/core/repair/share-gh.ts";
import { checkShared } from "../src/core/repair/shared.ts";
import { UnknownFaults } from "../src/core/repair/unknown.ts";
import { requestAction } from "../src/core/request-action.ts";
import { readTasks } from "../src/core/tasks.ts";
import { fixedDeny } from "../src/sensors/deny-list.mjs";
import { WRITE_PATHS } from "../src/server/guard.ts";
import { startServer } from "../src/server/http.ts";
import { PHONE_WRITE_PATHS } from "../src/server/phone-listener.ts";
import { shareView } from "../src/server/share-route.ts";
import { UNKNOWN_PATH, unknownRoute } from "../src/server/unknown-route.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const HUMAN = { kind: "human" } as const;
const LEAD = "session:lead-1";
const HOUR = 3_600_000;
const block = (value: unknown): string => `I looked.\n\n\`\`\`json\n${typeof value === "string" ? value : JSON.stringify(value)}\n\`\`\`\n`;
const CURE = block({ cause: "crashed-too-often", steps: ["plugin.start", "plugin.start"] });

/** A plugin that stays up only after a second start: ZenArch's own repair starts it once. Everything else is real. */
function setup(o: { lead?: "marked" | "live" | "none"; starts?: number } = {}) {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-unknown-"));
  dirs.push(home);
  const world = { ahead: 0, starts: 0, needs: o.starts ?? 2, get now() { return new Date(Date.now() + this.ahead); } };
  const ctx = checkContext(home, { settingsFile: path.join(home, "none.json"), freeBytes: async () => 1e12, now: () => world.now });
  ctx.live.add("plugin:weather", {
    finding: () => (world.starts >= world.needs ? { state: "ok", evidence: {} } : { state: "broken", symptom: "plugin-stopped", evidence: { crashes: 4, note: `${home}/x` } }),
    start: async () => void (world.starts += 1),
  });
  if (o.lead !== "none") setLeadMark(home, HUMAN, LEAD, true);
  if (o.lead === undefined || o.lead === "live") writeLink(home, { sessionId: "lead-1", pid: process.pid, cwd: "C:\\Users\\karim\\Secret Project", startedAt: new Date().toISOString() });
  saveAutonomy(home, HUMAN, [{ agent: "lead-1", kind: "call-mcp-tool", decision: "allow" }]);
  const engine = new RepairEngine(ctx, new Health(ctx), { confirmMs: 0, local: () => learnedRemedies(home) });
  const history = new IncidentHistory(home, () => world.now);
  engine.onRecord = (d, at) => history.add(d, at);
  const help = new UnknownFaults(home, engine, history, () => world.now);
  const send = async () => {
    const [f] = help.view().faults;
    return help.send(HUMAN, f!.part, f!.sha256, LEAD);
  };
  const report = (task: string, text: string, by = "lead-1") => requestAction({ kind: "task.report", target: task, params: { summary: "Found it", report: text }, source: { kind: "agent", id: by } }, { home, now: world.now });
  /** From the fault to what the lead said. */
  const ask = async (text: string) => {
    await engine.round();
    const task = await send();
    assert.equal((await report(task, text)).outcome, "done");
    help.tick();
    await engine.round([]);
    return help.view().asks[0]!;
  };
  const plugin = () => engine.state().find((p) => p.part === "plugin:weather")!;
  return { home, world, engine, history, help, send, report, ask, plugin };
}

describe("an unknown fault (P6-101)", () => {
  it("from a planted fault to a repair that can be shared: each step waits for the human", async () => {
    const t = setup();
    await t.engine.round();
    assert.equal(t.plugin().repair, "set-aside");
    const [fault] = t.help.view().faults;
    assert.deepEqual([fault!.part, fault!.symptom, fault!.why], ["plugin:weather", "plugin-stopped", "not-cured"]);
    assert.match(fault!.text, /- plugin-start: plugin\.start: rolled-back/);
    assert.equal(readMessages(t.home, "lead-1").length, 0, "told to the human first: nothing left yet");
    assert.equal(readTasks(t.home).tasks.length, 0);

    const ask = await t.ask(CURE);
    assert.deepEqual([ask.state, ask.why], ["proposed", null]);
    const before = t.world.starts;
    const waits = t.plugin().waits!;
    assert.deepEqual([waits.remedy, waits.level, waits.origin], [ask.repair, 1, "local"], "a level 1 repair of ours runs alone, this one asks");
    await t.engine.round();
    assert.equal(t.world.starts, before, "nothing ran without the yes");
    assert.equal(t.help.view().learned[0]!.kept, false);

    for (let i = 0; i < 5; i++) {
      t.world.starts = 0;
      t.world.ahead += HOUR;
      await t.engine.round();
      assert.equal(t.plugin().waits?.remedy, ask.repair, `asks again, time ${i + 1}`);
      assert.equal(await t.engine.answer("plugin:weather", ask.repair!, true, HUMAN), "repaired");
    }
    assert.deepEqual([t.help.view().asks[0]!.state, t.help.view().learned[0]!.kept], ["kept", true]);
    const { ready } = shareView(t.home, t.engine, new AutoShare(t.home, () => t.engine.remedies), t.world.now);
    assert.deepEqual(ready.map((r) => r.id), [ask.repair]);
    const { repair } = checkShared(ready[0]!.text, ready[0]!.path.slice("repairs/".length));
    assert.deepEqual([repair?.steps, repair?.counts], [["plugin.start", "plugin.start"], { tries: 5, successes: 5, rollbacks: 0 }]);
  });

  it("what leaves: the text the human saw, with no path, no name of a person and no secret", async () => {
    const t = setup();
    await t.engine.round();
    const shown = t.help.view().faults[0]!.text;
    const task = await t.send();
    const sent = readMessages(t.home, "lead-1").at(-1)!.text;
    for (const line of shown.split("\n")) assert.ok(sent.includes(line), line);
    for (const bad of [t.home, tmpdir(), "karim", "\\"]) assert.ok(!sent.includes(bad), bad);
    assert.deepEqual(t.help.view().leads, [{ id: LEAD, project: "Secret Project", canReport: true }]);
    assert.equal(readTasks(t.home).tasks.find((x) => x.id === task)?.status, "doing");
    assert.deepEqual(t.help.view().faults, [], "the same fault is not offered twice");
  });

  it("with no lead it says so, and nothing is made", async () => {
    for (const [lead, waits] of [["none", "no-lead"], ["marked", "not-live"]] as const) {
      const t = setup({ lead });
      await t.engine.round();
      const v = t.help.view();
      assert.deepEqual([v.waits, v.leads, v.faults.length], [waits, [], 1]);
      await assert.rejects(t.send(), /lead/);
      assert.deepEqual([readTasks(t.home).tasks.length, t.help.view().asks.length], [0, 0]);
    }
  });

  it("says when the policy would stop the lead's report, as it does without a rule; then the question stays open", async () => {
    const t = setup();
    saveAutonomy(t.home, HUMAN, []);
    await t.engine.round();
    assert.equal(t.help.view().leads[0]!.canReport, false);
    const task = await t.send();
    assert.equal((await t.report(task, CURE)).outcome, "asks");
    t.help.tick();
    assert.equal(t.help.view().asks[0]!.state, "sent");
    saveAutonomy(t.home, HUMAN, [{ agent: "lead-1", kind: "call-mcp-tool", decision: "allow" }]);
    assert.equal(t.help.view().leads[0]!.canReport, true);
    assert.equal((await t.report(task, CURE)).outcome, "done");
    t.help.tick();
    assert.equal(t.help.view().asks[0]!.state, "proposed");
  });

  it("only the human, only the text on the screen, one lead at a time, and not while stopped", async () => {
    const t = setup();
    await t.engine.round();
    const f = t.help.view().faults[0]!;
    await assert.rejects(t.help.send({ kind: "agent", id: "lead-1" }, f.part, f.sha256, LEAD), /only the human/);
    await assert.rejects(t.help.send({ kind: "automation", id: "repair" }, f.part, f.sha256, LEAD), /only the human/);
    await assert.rejects(t.help.send(HUMAN, f.part, "0".repeat(64), LEAD), /text changed/);
    await assert.rejects(t.help.send(HUMAN, f.part, f.sha256, "session:other"), /not a connected lead/);
    halt(t.home, HUMAN);
    assert.equal(t.help.view().waits, "stopped");
    await assert.rejects(t.send(), /stopped/);
    assert.equal(readTasks(t.home).tasks.length, 0);
  });

  it("an answer that is not a repair is kept as text, and nothing runs", async () => {
    const t = setup();
    const ask = await t.ask(`Run this: <script>alert(1)</script>\n${block({ cause: "crashed-too-often", steps: ["plugin.start"], command: "rm" })}`);
    assert.equal(ask.state, "text");
    assert.ok(ask.answer!.includes("<script>alert(1)"), "as given: the page shows it as plain text");
    assert.ok(ask.why!.length > 0 && !ask.why!.includes("rm"));
    assert.deepEqual([learnedRemedies(t.home), t.plugin().repair], [[], "set-aside"]);
    assert.equal(t.help.view().faults.length, 1, "the human may ask again");
  });

  it("only the steps and names of the core get through", () => {
    const fault = { part: "plugin:weather", symptom: "plugin-stopped", evidence: { crashes: 4 } } as const;
    const why = (text: string, f: Parameters<typeof proposalIn>[1] = fault): string => {
      const r = proposalIn(text, f, REMEDIES);
      return "why" in r ? r.why : "ACCEPTED";
    };
    const two = ["plugin.start", "plugin.start"];
    assert.equal(why(CURE), "ACCEPTED");
    for (const [name, text] of Object.entries({
      none: "plugin.start twice", two: CURE + CURE, open: "```json\n{}", notJson: block("{"), list: block([1]), nothing: block("null"),
      level: block({ cause: "crashed-too-often", steps: two, level: 0 }), symptom: block({ symptom: "disk-low", cause: "crashed-too-often", steps: two }),
      origin: block({ cause: "crashed-too-often", steps: two, origin: "core" }), proto: block('{"cause":"crashed-too-often","steps":["plugin.start","plugin.start"],"__proto__":{"x":1}}'),
      unknownStep: block({ cause: "crashed-too-often", steps: ["shell.run"] }), inherited: block({ cause: "crashed-too-often", steps: ["constructor"] }),
      command: block({ cause: "crashed-too-often", steps: ["plugin.start; rm -rf /"] }), otherPart: block({ cause: "crashed-too-often", steps: ["index.remove"] }),
      outside: block({ cause: "crashed-too-often", steps: ["sensors.restore"] }), cause: block({ cause: "see https://example.com", steps: two }),
      six: block({ cause: "crashed-too-often", steps: Array(6).fill("plugin.start") }), same: block({ cause: "crashed-too-often", steps: ["plugin.start"] }),
      when: block({ cause: "crashed-too-often", steps: two, when: { silent: true } }), otherWhen: block({ cause: "crashed-too-often", steps: two, when: { crashes: 4 } }),
    })) assert.notEqual(why(text), "ACCEPTED", name);
    const control = { part: "control:policy", symptom: "document-damaged", evidence: { copy: true, cut: true } } as const;
    for (const step of ["document.safe", "document.restore"]) assert.notEqual(why(block({ cause: "document-damaged", steps: [step] }), control), "ACCEPTED", step);
    const t0 = performance.now();
    why("```json\n".repeat(8000));
    assert.ok(performance.now() - t0 < 1000, "a hostile text is read in one pass");
  });

  it("another session cannot answer, and a lead that stops ends the question", async () => {
    const t = setup();
    await t.engine.round();
    const task = await t.send();
    assert.notEqual((await t.report(task, CURE, "other")).outcome, "done");
    t.help.tick();
    assert.equal(t.help.view().asks[0]!.state, "sent");
    endDelegation(t.home, HUMAN, task, "gone");
    t.help.tick();
    assert.deepEqual([t.help.view().asks[0]!.state, learnedRemedies(t.home).length], ["ended", 0]);
  });

  it("a no takes the repair away; forget does too; a file changed by hand gains nothing", async () => {
    const t = setup();
    const ask = await t.ask(CURE);
    assert.equal(await t.engine.answer("plugin:weather", ask.repair!, false, HUMAN), "declined");
    assert.deepEqual([t.help.view().asks[0]!.state, learnedRemedies(t.home), t.help.view().faults], ["declined", [], []]);

    const u = setup();
    const other = await u.ask(CURE);
    assert.throws(() => u.help.forget({ kind: "agent", id: "lead-1" }, other.repair!), /only the human/);
    u.help.forget(HUMAN, other.repair!);
    assert.equal(u.plugin().waits, undefined);
    assert.equal(await u.engine.answer("plugin:weather", other.repair!, true, HUMAN), false);

    const doc = { ...loadLearned(u.home), repairs: [{ core: { symptom: "plugin-stopped", cause: "crashed-too-often", steps: ["sensors.install"] }, kept: true, at: new Date().toISOString() }] };
    mkdirSync(path.join(u.home, "control"), { recursive: true });
    writeFileSync(path.join(u.home, "control", "learned-repairs.json"), JSON.stringify(doc));
    assert.deepEqual(learnedRemedies(u.home), []);
    writeFileSync(path.join(u.home, "control", "learned-repairs.json"), "{");
    assert.deepEqual([learnedRemedies(u.home), u.help.view().damaged], [[], true]);
  });

  it("a fault that nothing matches is told once it lasts, with one incident; not now keeps it quiet for a day", async () => {
    const t = setup();
    const engine = new RepairEngine(checkContext(t.home, { now: () => t.world.now }), new Health(checkContext(t.home, { now: () => t.world.now }), {
      disk: () => [], audit: () => [], control: () => [], index: () => [], plugin: () => [], adapter: () => [],
      sensors: () => [{ part: "sensors", state: "weak", symptom: "sensors-partial", evidence: { accepted: "no" } }],
    }), { confirmMs: 0 });
    const history = new IncidentHistory(t.home, () => t.world.now);
    engine.onRecord = (d, at) => history.add(d, at);
    const help = new UnknownFaults(t.home, engine, history, () => t.world.now);
    await engine.round();
    assert.deepEqual(help.view().faults, [], "it may pass by itself");
    t.world.ahead += ROUND_MS;
    await engine.round();
    await engine.round();
    const [f] = help.view().faults;
    assert.deepEqual([f!.why, history.recent().map((i) => [i.result, i.rule, i.remedy])], ["no-remedy", [["told", "no-remedy", null]]]);
    assert.match(f!.text, /no step for this part/);
    help.later(HUMAN, "sensors");
    assert.deepEqual(help.view().faults, []);
    t.world.ahead += 25 * HOUR;
    assert.equal(help.view().faults.length, 1);
  });

  it("the route: the same shapes, for the human on the PC only", async () => {
    assert.ok(WRITE_PATHS.includes(UNKNOWN_PATH) && !(PHONE_WRITE_PATHS as readonly string[]).includes(UNKNOWN_PATH));
    assert.ok(fixedDeny({ tool: "Bash", input: { command: `curl -X POST http://127.0.0.1:1${UNKNOWN_PATH}` } } as never) !== undefined);
    const t = setup();
    await t.engine.round();
    const s = await startServer({ home: t.home, port: 0, token: "tok", routes: [unknownRoute(t.help)] });
    const call = async (body?: object) => {
      const origin = `http://127.0.0.1:${s.port}`;
      const r = await fetch(`${origin}${UNKNOWN_PATH}`, { headers: { "x-zenarch-token": "tok", "content-type": "application/json", origin, "sec-fetch-site": "same-origin" }, ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }) });
      return { status: r.status, body: (await r.json()) as Record<string, any> };
    };
    try {
      const v = (await call()).body;
      assert.deepEqual(Object.keys(v), ["faults", "leads", "waits", "asks", "learned", "damaged"]);
      assert.deepEqual(Object.keys(v["faults"][0]), ["part", "symptom", "evidence", "since", "why", "text", "sha256"]);
      assert.equal((await call({ op: "send", part: "plugin:weather" })).status, 400);
      assert.equal((await call({ op: "run" })).status, 400);
      assert.equal((await call({ op: "forget", id: "x" })).status, 409);
      const sent = await call({ op: "send", part: "plugin:weather", sha256: v["faults"][0].sha256, lead: LEAD });
      assert.deepEqual([sent.status, sent.body["ok"], sent.body["unknown"].asks[0].state], [200, true, "sent"]);
      assert.match(sent.body["task"], /^t-/);
    } finally {
      await s.close();
    }
  });
});
