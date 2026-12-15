import assert from "node:assert/strict";
import { test } from "node:test";

import type { AuditEntry } from "../src/core/audit.ts";
import { dailyReview, dailyReviewMarkdown, reviewWindow } from "../src/core/daily-review.ts";
import type { Sitrep } from "../src/core/sitrep.ts";

const now = new Date(2026, 11, 15, 9, 30);
const { from, to } = reviewWindow(now);
const base: Sitrep = { from: from.toISOString(), to: to.toISOString(), sessions: [], needsYou: [], agents: [], autoRuns: [], contacts: [], quota: { recorded: false, why: "no status line data yet" } };
let seq = 0;
const entry = (ts: Date, action: string, detail: unknown): AuditEntry => ({ v: 1, seq: ++seq, ts: ts.toISOString(), actor: "board", action, detail, prev: "", hash: "" });

test("the window starts at local midnight yesterday and ends now", () => {
  assert.equal(from.getTime(), new Date(2026, 11, 14).getTime());
  assert.equal(to.getTime(), now.getTime());
});

test("an empty day says so in each of the five sections", () => {
  const md = dailyReviewMarkdown(dailyReview(base, [], now));
  assert.ok(md.startsWith("# Daily Review 2026-12-15\n"));
  assert.deepEqual(md.split("\n").filter((l) => l.startsWith("## ")), ["## What waits for you", "## What was done", "## What did not go well", "## Your decisions", "## Quota"]);
  for (const s of ["Nothing waits for you.", "Nothing was done.", "Nothing went wrong.", "You took no decision.", "Not recorded (no status line data yet)."]) assert.ok(md.includes(s), s);
});

test("a full day lists waits, work, failures, the human's answers in the window only, and the quota", () => {
  const sitrep: Sitrep = {
    ...base,
    sessions: [
      { session: "s1", project: "blog", state: "idle", ended: true, prompts: 3, toolCalls: 9, toolFailures: 0, filesChanged: ["post.md"] },
      { session: "s2", project: "api", state: "stuck", ended: false, prompts: 1, toolCalls: 2, toolFailures: 2, filesChanged: [], blocker: "repeated tool failures" },
    ],
    needsYou: [{ session: "s3", reason: "input", since: to.toISOString(), waitingMs: 0 }],
    quota: { recorded: true, ts: to.toISOString(), fiveHourPct: 12 },
  };
  const audit = [
    entry(new Date(2026, 11, 13, 23, 59), "decision.answer", { behavior: "allow", tool: "Bash", session: "s1" }),
    entry(new Date(2026, 11, 14, 10, 0), "decision.answer", { behavior: "deny", tool: "Write", session: "s2" }),
    entry(new Date(2026, 11, 14, 11, 0), "chat.launch", {}),
    entry(new Date(2026, 11, 15, 8, 0), "decision.answer", { behavior: "allow", tool: "Edit" }),
  ];
  const r = dailyReview(sitrep, audit, now);
  assert.deepEqual(r.decisions.map((d) => `${d.behavior} ${d.tool}`), ["deny Write", "allow Edit"], "only answers inside the window");
  const md = dailyReviewMarkdown(r);
  assert.ok(md.includes("- s3: input, waiting 0 min"));
  assert.ok(md.includes("- s1 (blog): ended, 3 prompts, 9 tool calls, files: post.md"));
  assert.ok(md.includes("- s2 (api): repeated tool failures"));
  assert.ok(md.includes("- Denied Write (s2) at "));
  assert.ok(md.includes("5-hour 12%"));
});
