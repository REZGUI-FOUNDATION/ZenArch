import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { isEvalPath, judge, recordEvalResult } from "../src/core/eval-runner.ts";
import type { EvalCheck } from "../src/core/eval-runner.ts";
import { Journal } from "../src/core/journal.ts";

const files: Record<string, string> = { "README.md": "# Blog\nHello world\n" };
const read = (rel: string): string | undefined => files[rel];
const proof = { files: [{ path: "README.md", exists: true }], commands: [{ command: "npm test", ok: true }, { command: "make lint", ok: false }] };

test("each check kind passes and fails by rules, never by a model", () => {
  const checks: EvalCheck[] = [
    { kind: "test-ran" },
    { kind: "diff-exists" },
    { kind: "paths-in-folder" },
    { kind: "file-exists", path: "README.md" },
    { kind: "file-exists", path: "MISSING.md" },
    { kind: "file-contains", path: "README.md", text: "Hello world" },
    { kind: "file-contains", path: "README.md", text: "Goodbye" },
    { kind: "command-ran", command: "npm test" },
    { kind: "command-ran", command: "make lint" },
    { kind: "command-ran", command: "make build" },
    { kind: "file-exists", path: "../secrets.txt" },
  ];
  assert.deepEqual(judge(checks, proof, "/p", read).map((r) => r.result), ["pass", "pass", "pass", "pass", "fail", "pass", "fail", "pass", "fail", "fail", "fail"]);
  assert.equal(judge([{ kind: "file-exists", path: "/etc/passwd" }], proof, "/p", () => "x")[0]!.why, "the path is not inside the folder");
});

test("eval paths stay inside the folder", () => {
  assert.deepEqual(["a/b.md", "a/../../b", "../b", "/b", "C:\\b", "", "a\nb"].map(isEvalPath), [true, false, false, false, false, false, false]);
});

test("the result goes to the journal with no goal and no report text", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-eval-"));
  try {
    const checks = judge([{ kind: "test-ran" }, { kind: "file-contains", path: "README.md", text: "Goodbye" }], proof, "/p", read);
    const event = await recordEvalResult(home, { set: "blog-set", task: "e1", target: "session:abc", model: "Opus", ms: 1200, checks });
    assert.equal(event.pass, false);
    const lines = new Journal(home).readAll().records.filter((r) => r.type === "eval.result");
    assert.equal(lines.length, 1);
    assert.deepEqual(lines[0]!.data, event);
    await assert.rejects(recordEvalResult(home, { set: "../x", task: "e1", target: "t", ms: 1, checks }));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
