import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { translate } from "../ui/src/lib/i18n.ts";
import type { Sitrep } from "../ui/src/lib/api.ts";
import { summarize } from "../ui/src/lib/report.ts";

const base = { prompts: 0, toolCalls: 0, toolFailures: 0, filesChanged: [] as string[], ended: false };
const agent = { nativeStatus: "x", openIssues: 0, liveRuns: 0, paused: false, ended: false };
const report: Sitrep = {
  from: "a", to: "b", needsYou: [], autoRuns: [], contacts: [], quota: { recorded: false, why: "t" },
  sessions: [
    { ...base, session: "s1", state: "working", prompts: 2, toolCalls: 10, toolFailures: 1, filesChanged: ["a.ts", "b.ts"] },
    { ...base, session: "s2", state: "idle" },
    { ...base, session: "s3", state: "idle", toolCalls: 30, filesChanged: ["a.ts"] },
    { ...base, session: "s4", state: "working", ended: true, prompts: 1, toolCalls: 5 },
  ],
  agents: [{ company: "c1", source: "paperclip", seenAt: "t", pendingApprovals: 0, agents: [
    { ...agent, agent: "a1", name: "A", state: "working" }, { ...agent, agent: "a2", name: "B", state: "stuck" },
    { ...agent, agent: "a3", name: "C", state: "idle" }, { ...agent, agent: "a4", name: "D", state: "idle", ended: true },
  ] }],
};

test("the report counts the whole window, lists busy sessions first and only counts quiet ones", () => {
  const r = summarize(report);
  assert.deepEqual(r.active.map((x) => x.session), ["s3", "s1"]);
  assert.equal(r.quiet, 1);
  assert.deepEqual([r.prompts, r.toolCalls, r.toolFailures, r.files], [3, 45, 1, 2]);
  assert.deepEqual(r.companies, [{ key: "paperclip:c1", name: "c1", total: 3, working: 1, stuck: 1, idle: 1, seenAt: "t" }]);
});

test("a company that does not answer has its agents counted as unknown, with the time it was lost (audit item 2.9)", () => {
  const lost: Sitrep = { ...report, agents: report.agents.map((c) => ({ ...c, unreachableSince: "2026-12-18T09:00:00.000Z" })) };
  const [line] = summarize(lost).companies;
  assert.equal(line?.lostSince, "2026-12-18T09:00:00.000Z");
  assert.equal(line?.total, 3);
  const words = readFileSync(new URL("../ui/src/components/Report.tsx", import.meta.url), "utf8");
  assert.match(words, /c\.lostSince === undefined \?/, "the card shows Lost instead of the old working, stuck and idle counts");
  assert.equal(translate("en", "link.agentUnknown"), "Unknown (company not answering)");
});
