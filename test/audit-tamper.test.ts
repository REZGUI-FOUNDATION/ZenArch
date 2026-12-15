// Milestone M4-C (task P4-025): a tampered audit log is detected through `zenarch audit verify`,
// which names the day file and the line. Each case edits the files on disk as an attacker would.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { main } from "../src/cli/main.ts";

const DAY = "2026-12-15";
const at = (i: number) => new Date(Date.UTC(2026, 11, 15, 10, 0, i));

function homeWith5(): { home: string; file: string; lines: string[] } {
  const home = mkdtempSync(path.join(tmpdir(), "zen-tamper-"));
  const log = new AuditLog(home);
  for (let i = 1; i <= 5; i++) log.append({ actor: "test", action: "demo.step", target: `t${i}` }, { at: at(i) });
  const file = path.join(home, "audit", `${DAY}.jsonl`);
  return { home, file, lines: readFileSync(file, "utf8").trimEnd().split("\n") };
}

async function verify(home: string): Promise<{ code: number; out: string }> {
  const out: string[] = [];
  const code = await main(["audit", "verify", "--home", home], { out: (s) => void out.push(s), err: (s) => void out.push(s) });
  return { code, out: out.join("\n") };
}

const write = (file: string, lines: string[], tail = "\n") => writeFileSync(file, lines.join("\n") + tail);

describe("tampered audit lines are detected (P4-025, milestone M4-C)", () => {
  test("the untouched log verifies", async () => {
    const { home } = homeWith5();
    assert.equal((await verify(home)).code, 0);
  });

  test("one changed value in line 3", async () => {
    const { home, file, lines } = homeWith5();
    lines[2] = lines[2]!.replace('"target":"t3"', '"target":"tX"');
    write(file, lines);
    const r = await verify(home);
    assert.equal(r.code, 1);
    assert.match(r.out, new RegExp(`audit/${DAY}\\.jsonl line 3: hash does not match the content`));
  });

  test("a line deleted in the middle", async () => {
    const { home, file, lines } = homeWith5();
    lines.splice(1, 1);
    write(file, lines);
    const r = await verify(home);
    assert.equal(r.code, 1);
    assert.match(r.out, /line 2: seq is 3, expected 2/);
  });

  test("two lines swapped", async () => {
    const { home, file, lines } = homeWith5();
    [lines[3], lines[4]] = [lines[4]!, lines[3]!];
    write(file, lines);
    const r = await verify(home);
    assert.equal(r.code, 1);
    assert.match(r.out, /line 4: seq is 5, expected 4/);
  });

  test("a line rebuilt with a fresh hash still breaks the chain", async () => {
    const { home, file, lines } = homeWith5();
    const forge = new AuditLog(mkdtempSync(path.join(tmpdir(), "zen-forge-")));
    forge.append({ actor: "test", action: "other" }, { at: at(1) });
    const forged = forge.append({ actor: "test", action: "demo.step", target: "forged" }, { at: at(2) });
    lines[1] = JSON.stringify(forged);
    write(file, lines);
    const r = await verify(home);
    assert.equal(r.code, 1);
    assert.match(r.out, /line 2: prev does not match the previous hash/);
  });

  test("a torn last line", async () => {
    const { home, file, lines } = homeWith5();
    lines[4] = lines[4]!.slice(0, 40);
    write(file, lines, "");
    const r = await verify(home);
    assert.equal(r.code, 1);
    assert.match(r.out, /line 5: torn last line/);
  });
});
