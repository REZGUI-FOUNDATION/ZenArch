import assert from "node:assert/strict";
import { test } from "node:test";
import type { Proof } from "../src/core/receipts.ts";
import { checksPass, isOutside, isTestCommand, runChecks } from "../src/core/review-checks.ts";

const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);
const proof = (p: Partial<Proof>): Proof => ({ files: [], commands: [], ...p });

const cases: { name: string; proof: Proof; folder?: string; tests?: string[]; want: [string, string, string] }[] = [
  { name: "a good result", proof: proof({ files: [{ path: "src/a.ts", exists: true }], commands: [{ command: "npm test", ok: true }] }), folder: "/p", want: ["pass", "pass", "pass"] },
  { name: "no test run", proof: proof({ files: [{ path: "src/a.ts", exists: true }], commands: [{ command: "ls", ok: true }] }), folder: "/p", want: ["fail", "pass", "pass"] },
  { name: "the last test run failed", proof: proof({ files: [{ path: "a", exists: true }], commands: [{ command: "npm test", ok: true }, { command: "npm test", ok: false }] }), folder: "/p", want: ["fail", "pass", "pass"] },
  { name: "a failed run then a passing one", proof: proof({ files: [{ path: "a", exists: true }], commands: [{ command: "pytest -q", ok: false }, { command: "cd x && pytest -q", ok: true }] }), folder: "/p", want: ["pass", "pass", "pass"] },
  { name: "a file outside the folder", proof: proof({ files: [{ path: "/etc/hosts", exists: true }], commands: [{ command: "go test ./...", ok: true }] }), folder: "/p", want: ["pass", "pass", "fail"] },
  { name: "a commit range alone", proof: proof({ diff: { from: SHA_A, to: SHA_B }, commands: [{ command: "make check", ok: true }] }), folder: "/p", tests: ["make check"], want: ["pass", "pass", "pass"] },
  { name: "only deleted files", proof: proof({ files: [{ path: "a", exists: false }] }), want: ["fail", "fail", "not-recorded"] },
  { name: "a word that only starts like a test", proof: proof({ commands: [{ command: "npm tester", ok: true }, { command: "echo npm test", ok: true }] }), want: ["fail", "fail", "not-recorded"] },
];

for (const c of cases) {
  test(`review checks: ${c.name}`, () => {
    const got = runChecks(c.proof, { ...(c.folder === undefined ? {} : { folder: c.folder }), ...(c.tests === undefined ? {} : { testCommands: c.tests }) });
    assert.deepEqual(got.map((r) => r.id), ["test-ran", "diff-exists", "paths-in-folder"]);
    assert.deepEqual(got.map((r) => r.result), c.want);
    assert.equal(checksPass(got), !c.want.includes("fail"));
  });
}

test("outside paths: absolute, a drive letter, a share or a climb", () => {
  assert.deepEqual(["/a", "C:\\x", "c:/x", "\\\\srv\\s", "..", "../a", "..\\a", "a/../b", "src/a.ts", "..a"].map(isOutside), [true, true, true, true, true, true, true, false, false, false]);
  assert.equal(isTestCommand("  npm   test  ", ["npm test"]), true);
  assert.equal(isTestCommand("npm ci; npm test -- --x", ["npm test"]), true);
});

test("a failure names at most five outside paths", () => {
  const files = Array.from({ length: 7 }, (_, i) => ({ path: `/x/${i}`, exists: true }));
  const why = runChecks(proof({ files }), { folder: "/p" })[2]!.why;
  assert.match(why, /\/x\/4 and 2 more$/);
});
