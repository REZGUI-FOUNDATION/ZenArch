import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { changeHosts, normHost, readHosts } from "../src/core/computer.ts";
import { classifyAction } from "../src/sensors/computer-levels.mjs";

const human = { kind: "human" as const };

test("the lists start empty; the human adds and removes hosts, each change audited", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-computer-"));
  try {
    assert.deepEqual(readHosts(home), { payments: [], security: [] });
    const audits: unknown[] = [];
    assert.equal(changeHosts(home, human, { op: "add", list: "payments", host: "Pay.Example.com." }, (e) => audits.push(e)), true);
    assert.equal(changeHosts(home, human, { op: "add", list: "payments", host: "pay.example.com" }), false, "already there");
    assert.equal(changeHosts(home, human, { op: "add", list: "security", host: "account.example.net" }, (e) => audits.push(e)), true);
    assert.deepEqual(readHosts(home), { payments: ["pay.example.com"], security: ["account.example.net"] });
    assert.equal(classifyAction({ verb: "click", url: "https://pay.example.com/buy" }, readHosts(home)).kind, "spend");
    assert.equal(changeHosts(home, human, { op: "remove", list: "payments", host: "pay.example.com" }, (e) => audits.push(e)), true);
    assert.deepEqual(readHosts(home).payments, []);
    assert.deepEqual(audits, [
      { action: "computer.change", target: "payments", detail: { op: "add", host: "pay.example.com" } },
      { action: "computer.change", target: "security", detail: { op: "add", host: "account.example.net" } },
      { action: "computer.change", target: "payments", detail: { op: "remove", host: "pay.example.com" } },
    ]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("an agent cannot change the lists, and a bad host is refused", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-computer-"));
  try {
    assert.throws(() => changeHosts(home, { kind: "agent", id: "s1" }, { op: "remove", list: "security", host: "account.example.net" }), /only the human/);
    for (const host of ["https://pay.example.com", "*.example.com", "pay.example.com:443", "localhost", "", 42]) {
      assert.equal(normHost(host), undefined, String(host));
      assert.throws(() => changeHosts(home, human, { op: "add", list: "payments", host }), /host name/);
    }
    assert.throws(() => changeHosts(home, human, { op: "add", list: "other", host: "a.example" }), /list is/);
    assert.deepEqual(readHosts(home), { payments: [], security: [] });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
