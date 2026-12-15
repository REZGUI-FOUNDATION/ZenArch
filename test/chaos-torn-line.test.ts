// Chaos test (task P4-053, design docs/design/P4-008-chaos.md): a crash in the middle of a write leaves a
// half line. The reader skips it and reports it, and the lines written after it are read, from both the
// core journal and the hook sensor.
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { Journal, utcDay } from "../src/core/journal.ts";
import { record } from "../src/sensors/observe.mjs";

const at = new Date("2026-12-15T10:00:00Z");

describe("a torn journal line (P4-053, milestone M4-H)", () => {
  it("is skipped and reported; records written after it are kept", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-torn-"));
    const j = new Journal(home);
    j.append("test.before", { n: 1 }, { at });
    const file = path.join(home, "events", `${utcDay(at)}.jsonl`);
    appendFileSync(file, '{"v":1,"id":"half","ts":"2026-12-15T10:00:01Z","ty');
    j.append("test.after", { n: 2 }, { at });
    record(home, { type: "hook.stop", data: { session_id: "s1" }, session: "s1", event: "Stop" }, at);
    const { records, bad } = j.read(utcDay(at));
    assert.deepEqual(records.map((r) => r.type), ["test.before", "test.after", "hook.stop"]);
    assert.equal(bad.length, 1);
    assert.equal(bad[0]!.line, 2);
    assert.equal(bad[0]!.reason, "not valid JSON");
    assert.equal(readFileSync(file, "utf8").endsWith("\n"), true);
  });

  it("a file that ends cleanly gets no extra empty line", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-torn-"));
    const j = new Journal(home);
    j.append("test.one", 1, { at });
    j.append("test.two", 2, { at });
    const text = readFileSync(path.join(home, "events", `${utcDay(at)}.jsonl`), "utf8");
    assert.equal(text.split("\n").length, 3);
    assert.deepEqual(j.read(utcDay(at)).bad, []);
  });
});
