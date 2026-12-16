import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { DEFAULT_REVIEW, MAX_TEST_COMMANDS, parseReview, readReview, setReview } from "../src/core/review.ts";

const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-review-"));
const human = { kind: "human" as const };
const audit = (home: string): string => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

test("the review gate is off by default, a damaged document is an error and a bad field falls back", () => {
  const home = tmp();
  try {
    assert.deepEqual(readReview(home), DEFAULT_REVIEW);
    mkdirSync(path.join(home, "control"), { recursive: true });
    writeFileSync(path.join(home, "control", "review.json"), "{ broken");
    assert.throws(() => readReview(home), /damaged/, "a damaged file never turns the gate off in silence (P4-064)");
    assert.deepEqual(parseReview({ v: 1, on: "yes", testCommands: ["a\nb"], reviewers: { "/p": "../x" } }), DEFAULT_REVIEW, "each bad field falls back");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the human changes the settings; the audit names the fields, never the values", () => {
  const home = tmp();
  try {
    const s = setReview(home, human, { on: true, testCommands: [" make  check ", "make check", "just test"], reviewers: { "/home/x/blog": "session:rev-1" } });
    assert.deepEqual(s, { on: true, testCommands: ["make check", "just test"], reviewers: { "/home/x/blog": "session:rev-1" } });
    assert.deepEqual(readReview(home), s);
    assert.deepEqual(setReview(home, human, { on: false }).testCommands, ["make check", "just test"], "a patch keeps the other fields");
    const text = audit(home);
    assert.equal(text.match(/"action":"review.change"/g)?.length, 2);
    assert.doesNotMatch(text, /make check|rev-1|blog/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("an agent source and bad values are refused and write nothing", () => {
  const home = tmp();
  try {
    assert.throws(() => setReview(home, { kind: "agent", id: "a" }, { on: true }), /only the human/);
    assert.throws(() => setReview(home, human, { on: 1 }), /true or false/);
    assert.throws(() => setReview(home, human, { testCommands: Array.from({ length: MAX_TEST_COMMANDS + 1 }, (_, i) => `t${i}`) }), /at most/);
    assert.throws(() => setReview(home, human, { reviewers: { "/p": "nobody" } }), /register id/);
    assert.throws(() => setReview(home, human, {}), /nothing to change/);
    assert.equal(existsSync(path.join(home, "control", "review.json")), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
