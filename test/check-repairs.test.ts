// Task P6-104: the script that checks a shared repair before a person does.
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { checkAll, checkRepair } from "../scripts/check-repairs.ts";
import { fileText, sharedId } from "../src/core/repair/shared.ts";
import type { SharedRepair } from "../src/core/repair/shared.ts";

const FIXTURES = path.join(import.meta.dirname, "fixtures", "repairs");
const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const fixture = (part: string): SharedRepair => JSON.parse(readFileSync(path.join(FIXTURES, part, readdirSync(path.join(FIXTURES, part))[0]!), "utf8")) as SharedRepair;
const changed = (part: string, over: Partial<SharedRepair>): string => {
  const r = { ...fixture(part), ...over };
  return fileText({ ...r, id: sharedId(r) });
};

describe("the check of shared repairs (P6-104)", () => {
  it("passes every fixture: caused, asked, repaired, checked, rolled back; and an empty folder", async () => {
    const lines: string[] = [];
    assert.equal(await checkAll(FIXTURES, (l) => lines.push(l)), 0, lines.join("\n"));
    assert.equal(lines.filter((l) => l.startsWith("ok")).length, 5);
    const empty = mkdtempSync(path.join(tmpdir(), "zenarch-check-"));
    dirs.push(empty);
    writeFileSync(path.join(empty, "README.md"), "# Shared repairs\n");
    assert.equal(await checkAll(empty, (l) => lines.push(l)), 0);
    assert.equal(lines.at(-1), "No shared repair to check.");
  });

  it("a repair that does not cure, or whose conditions do not fit the fault, is refused with the reason", async () => {
    const always = { when: undefined } as unknown as Partial<SharedRepair>;
    assert.deepEqual(await checkRepair(changed("control", { ...always, cause: "document-damaged", steps: ["document.own"] })), []);
    assert.match((await checkRepair(changed("control", { ...always, steps: ["document.own", "document.uncut"] }))).join(), /the check still sees the fault/);
    assert.match((await checkRepair(changed("control", { when: { cut: false } }))).join(), /does not fit the fault/);
  });

  it("a fault that the script cannot cause yet is refused with a clear sentence", async () => {
    // Today every fault a shared repair may name has its cause, so the script is asked without any.
    assert.match((await checkRepair(changed("index", {}), undefined, {})).join(), /cannot cause the fault index-unreadable yet/);
  });

  it("anything else in the folder is refused: a script, a file at another place, a broken file", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "zenarch-check-"));
    dirs.push(dir);
    cpSync(path.join(FIXTURES, "index"), path.join(dir, "audit"), { recursive: true });
    writeFileSync(path.join(dir, "run.sh"), "echo hello");
    writeFileSync(path.join(dir, "audit", "broken.json"), "{");
    const lines: string[] = [];
    assert.equal(await checkAll(dir, (l) => lines.push(l)), 1);
    assert.equal(lines.filter((l) => l.startsWith("BAD")).length, 3, lines.join("\n"));
    assert.match(lines.join("\n"), /not at its own place/);
  });

  it("one file alone can be checked from anywhere", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "zenarch-check-"));
    dirs.push(dir);
    const file = path.join(dir, "mine.json");
    writeFileSync(file, changed("index", {}));
    assert.equal(await checkAll(file, () => undefined), 0);
  });

  it("the workflow stays read only: no secret, no pull_request_target, the base and the head only through the environment", () => {
    const yml = readFileSync(".github/workflows/checks.yml", "utf8").replace(/^\s*#.*$/gm, "");
    assert.ok(!/pull_request_target|secrets\.|: write/.test(yml));
    assert.ok(yml.includes("node scripts/check-repairs.ts"));
    for (const uses of yml.match(/uses: .*/g) ?? []) assert.match(uses, /@[0-9a-f]{40} /);
  });
});
