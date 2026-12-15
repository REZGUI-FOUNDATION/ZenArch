import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { cleanDecisions, GRACE_MS, LONGEST_WAIT_MS, startDecisionCleaner } from "../src/core/decisions-clean.ts";

function withHome(fn: (home: string, put: (sub: string, name: string, ageMs: number) => string) => void): void {
  const home = mkdtempSync(path.join(tmpdir(), "zen-clean-"));
  const put = (sub: string, name: string, ageMs: number) => {
    const dir = path.join(home, "decisions", sub);
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, name);
    writeFileSync(file, "{}");
    const t = new Date(Date.now() - ageMs);
    utimesSync(file, t, t);
    return file;
  };
  try {
    fn(home, put);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

test("no decisions folder: nothing to clean", () => withHome((home) => assert.equal(cleanDecisions(home), 0)));

test("stale pending, answer and temp files go; files a waiting hook may still use stay", () =>
  withHome((home, put) => {
    const stale = LONGEST_WAIT_MS + GRACE_MS + 5_000;
    const gone = [put("pending", "a.json", stale), put("answers", "a.json", stale), put("answers", "b.json.1.tmp", stale)];
    const kept = [put("pending", "c.json", LONGEST_WAIT_MS), put("answers", "c.json", 1_000)];
    mkdirSync(path.join(home, "decisions", "pending", "old-folder"));
    assert.equal(cleanDecisions(home), 3);
    for (const f of gone) assert.equal(existsSync(f), false, f);
    for (const f of kept) assert.equal(existsSync(f), true, f);
    assert.equal(existsSync(path.join(home, "decisions", "pending", "old-folder")), true);
  }));

test("the cleaner runs at once at start", () =>
  withHome((home, put) => {
    const f = put("pending", "a.json", LONGEST_WAIT_MS + GRACE_MS + 5_000);
    const cleaner = startDecisionCleaner(home);
    cleaner.stop();
    assert.equal(existsSync(f), false);
  }));
