import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";

import { main } from "../src/cli/main.ts";
import { foldAgents } from "../src/core/agents.ts";
import { Journal, type JournalRecord } from "../src/core/journal.ts";
import { quotaCell } from "../src/core/sitrep.ts";
import { readTasks } from "../src/core/tasks.ts";
import { foldStatus } from "../src/core/status.ts";
import { demoRateLimits, demoSeed, demoStep, type DemoRecord } from "../src/demo/scenario.ts";
import { seedDemoHome, startDemoWriter } from "../src/demo/writer.ts";

const NOW = new Date("2026-12-13T12:00:00.000Z");

function asJournal(records: DemoRecord[]): JournalRecord[] {
  return records.map((r, i) => ({ v: 1, id: `d${i}`, ts: r.at.toISOString(), type: r.type, source: r.source, data: r.data }));
}
function tmp(): string {
  return mkdtempSync(path.join(tmpdir(), "zen-demo-"));
}
async function run(argv: string[]): Promise<{ code: number; err: string }> {
  const err: string[] = [];
  const code = await main(argv, { out: () => {}, err: (s) => void err.push(s) });
  return { code, err: err.join("\n") };
}

describe("demo scenario", () => {
  test("the seed folds into the five intended session states, plus eight quiet ones", () => {
    const rows = foldStatus(asJournal(demoSeed(NOW)), NOW);
    assert.equal(rows.length, 13);
    assert.ok(rows.every((r) => r.session.startsWith("demo-") && r.model === "demo-model"));
    const needs = rows.filter((r) => r.needsYou);
    assert.equal(needs.length, 1);
    assert.equal(needs[0]!.needsYou!.reason, "permission");
    assert.equal(rows.filter((r) => r.ended).length, 1);
    const live = rows.filter((r) => !r.ended && !r.needsYou);
    assert.equal(live.filter((r) => r.state === "working").length, 1);
    assert.equal(live.filter((r) => r.state === "stuck" && r.stuckReason === "failures").length, 1);
    assert.equal(live.filter((r) => r.state === "idle").length, 9);
  });
  test("the agents fold gives 5 agents and 1 pending approval, and a second company of 10", () => {
    const companies = foldAgents(asJournal(demoSeed(NOW)));
    assert.equal(companies.length, 2);
    assert.equal(companies[1]!.agents.length, 10);
    assert.equal(companies[0]!.company, "demo-co");
    assert.equal(companies[0]!.agents.length, 5);
    assert.equal(companies[0]!.pendingApprovals, 1);
    assert.ok(companies[0]!.agents.some((a) => a.paused));
    assert.ok(companies[0]!.agents.some((a) => a.state === "stuck"));
  });
  test("the fake rate limits are recorded", () => {
    const cell = quotaCell(demoRateLimits(NOW));
    assert.equal(cell.recorded, true);
  });
  test("40 steps are valid journal types with a notification and a failure", () => {
    const home = tmp();
    const journal = new Journal(home);
    const types = new Set<string>();
    for (let n = 0; n < 40; n++) {
      for (const r of demoStep(n, NOW)) {
        journal.append(r.type, r.data, { source: r.source, at: r.at });
        types.add(r.type);
      }
    }
    assert.ok(types.has("hook.notification"));
    assert.ok(types.has("hook.post-tool-use-failure"));
    assert.ok(types.has("contact.direct"), "a scripted direct contact (P1-077)");
    assert.equal(journal.readAll().bad.length, 0);
  });
  test("the cycle raises and clears needs-you", () => {
    const records = [...demoSeed(NOW)];
    let at = NOW.getTime();
    const seen: boolean[] = [];
    for (let n = 0; n < 20; n++) {
      for (const r of demoStep(n, new Date((at += 1000)))) records.push(r);
      seen.push(foldStatus(asJournal(records), new Date(at)).some((r) => r.needsYou));
    }
    assert.ok(seen.includes(true) && seen.includes(false));
  });
});

describe("demo writer and command", () => {
  test("seedDemoHome writes events, rate limits and the marker", () => {
    const home = tmp();
    seedDemoHome(home, NOW);
    assert.ok(existsSync(path.join(home, "DEMO")));
    assert.ok(JSON.parse(readFileSync(path.join(home, "sensors", "rate-limits.json"), "utf8")).rate_limits);
    assert.ok(new Journal(home).readAll().records.length > 20);
  });
  test("seedDemoHome writes one fake task in each state of the board, with an open step for you", () => {
    const home = tmp();
    seedDemoHome(home, NOW);
    const { tasks, problems } = readTasks(home);
    assert.deepEqual(problems, []);
    assert.deepEqual(tasks.map((t) => t.status).sort(), ["doing", "done", "inbox", "ready", "review", "waiting"]);
    assert.ok(tasks.every((t) => t.title.startsWith("Demo: ")));
    assert.equal(tasks.find((t) => t.status === "waiting")!.steps!.length, 1);
    assert.equal(tasks.find((t) => t.status === "done")!.noEvidence, true);
  });
  test("the live writer appends then stops", async () => {
    const home = tmp();
    const before = new Journal(home).readAll().records.length;
    const writer = startDemoWriter(home, { intervalMs: 20 });
    await new Promise((r) => setTimeout(r, 150));
    writer.stop();
    const after = new Journal(home).readAll().records.length;
    assert.ok(after > before);
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(new Journal(home).readAll().records.length, after);
  });
  test("the command refuses the real home and a non-demo folder with files", async () => {
    const real = tmp();
    const saved = process.env["ZENARCH_HOME"];
    process.env["ZENARCH_HOME"] = real;
    try {
      const r = await run(["demo", "--home", real]);
      assert.equal(r.code, 2);
      assert.match(r.err, /real ZenArch data/);
    } finally {
      if (saved === undefined) delete process.env["ZENARCH_HOME"];
      else process.env["ZENARCH_HOME"] = saved;
    }
    const other = tmp();
    writeFileSync(path.join(other, "mine.txt"), "x");
    const r2 = await run(["demo", "--home", other]);
    assert.equal(r2.code, 2);
    assert.match(r2.err, /not a demo folder/);
  });
});
