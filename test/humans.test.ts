import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { changeHuman, ensureOwner, readHumans, roleOf } from "../src/core/humans.ts";

const now = new Date("2026-12-15T12:00:00Z");
const local = { kind: "human" as const };

function withHome(fn: (home: string) => void): void {
  const home = mkdtempSync(path.join(tmpdir(), "zen-humans-"));
  try { fn(home); } finally { rmSync(home, { recursive: true, force: true }); }
}

test("the owner is created once; the start token on loopback is the owner", () => withHome((home) => {
  const id = ensureOwner(home, "Board", now);
  assert.match(id, /^human-[0-9a-f]{8}$/);
  assert.equal(ensureOwner(home, "Other", now), id);
  assert.equal(roleOf(local, readHumans(home)), "owner");
  assert.equal(roleOf({ kind: "agent", id: "s1" }, readHumans(home)), undefined);
}));

test("the owner adds, changes and revokes a human, each change audited", () => withHome((home) => {
  ensureOwner(home, "Board", now);
  const audits: unknown[] = [];
  const id = changeHuman(home, local, { op: "add", name: "Sam", role: "viewer" }, now, (e) => audits.push(e));
  assert.equal(roleOf({ kind: "human", id }, readHumans(home)), "viewer");
  changeHuman(home, local, { op: "role", id, role: "approver" }, now, (e) => audits.push(e));
  assert.equal(roleOf({ kind: "human", id }, readHumans(home)), "approver");
  changeHuman(home, local, { op: "revoke", id }, now, (e) => audits.push(e));
  assert.equal(roleOf({ kind: "human", id }, readHumans(home)), undefined);
  assert.deepEqual(audits.map((a) => (a as { detail: unknown }).detail), [{ op: "add", role: "viewer" }, { op: "role", role: "approver" }, { op: "revoke" }]);
}));

test("an agent, a viewer or an approver cannot change humans; the owner is never changed", () => withHome((home) => {
  const owner = ensureOwner(home, "Board", now);
  const viewer = changeHuman(home, local, { op: "add", name: "Sam", role: "viewer" }, now);
  const approver = changeHuman(home, local, { op: "add", name: "Ana", role: "approver" }, now);
  for (const source of [{ kind: "agent" as const, id: "s1" }, { kind: "human" as const, id: viewer }, { kind: "human" as const, id: approver }]) {
    assert.throws(() => changeHuman(home, source, { op: "add", name: "Eve", role: "approver" }, now), /only the owner/);
  }
  assert.throws(() => changeHuman(home, local, { op: "revoke", id: owner }, now), /owner cannot/);
  assert.throws(() => changeHuman(home, local, { op: "add", name: "Max", role: "owner" }, now), /role is/);
  assert.equal(Object.keys(readHumans(home)).length, 3);
}));
