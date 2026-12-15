// Milestone M4-F, second half (task P4-044): a secret written to a file shows in "needs you".
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { JournalRecord } from "../src/core/journal.ts";
import { secretsWritten } from "../src/core/secrets-written.ts";
import { buildSitrep, sitrepMarkdown } from "../src/core/sitrep.ts";

const at = (min: number) => new Date(Date.UTC(2026, 11, 15, 10, min));
const rec = (min: number, data: Record<string, unknown>, type = "secret.written"): JournalRecord => ({ v: 1, id: `r${min}`, ts: at(min).toISOString(), type, source: "claude-code", data });
const records = [
  rec(1, { hook_event_name: "SessionStart", session_id: "s1", cwd: "/work/site" }, "hook.session-start"),
  rec(2, { session_id: "s1", cwd: "/work/site", tool_name: "Write", file_path: "/work/site/.env", kinds: ["anthropic-key"] }),
  rec(3, { session_id: "s1", cwd: "/work/site", tool_name: "Edit", file_path: "/work/site/.env", kinds: ["anthropic-key", "password"] }),
  rec(4, { session_id: "s1", file_path: "C:\\work\\site\\keys.txt", kinds: ["github-token"] }),
  rec(5, { session_id: "s1", file_path: "/x/no-kinds", kinds: [] }),
];

describe("secrets written in the situation report (P4-044, milestone M4-F)", () => {
  it("one item per file, the latest, by name only unless paths are asked for", () => {
    const items = secretsWritten(records, at(0), at(10));
    assert.deepEqual(items.map((i) => [i.file, i.kinds.join("+"), i.project ?? "-"]), [
      [".env", "anthropic-key+password", "site"],
      ["keys.txt", "github-token", "-"],
    ]);
    assert.equal(secretsWritten(records, at(0), at(10), true)[0]!.file, "/work/site/.env");
    assert.deepEqual(secretsWritten(records, at(6), at(10)), []);
  });

  it("shows under Needs you in the report", () => {
    const report = buildSitrep(records, { from: at(0), to: at(10) });
    assert.equal(report.secretsWritten?.length, 2);
    const md = sitrepMarkdown(report);
    const needs = md.slice(md.indexOf("## Needs you"), md.indexOf("## Sessions"));
    assert.match(needs, /Secret written to \.env in site \(anthropic-key, password\)/);
    assert.doesNotMatch(needs, /Nothing needs you/);
    assert.equal(buildSitrep(records.slice(0, 1), { from: at(0), to: at(10) }).secretsWritten, undefined);
  });
});
