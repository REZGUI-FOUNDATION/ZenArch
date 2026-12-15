// Task P6-004: paired phones in the control state.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { CODE_TTL_MS, listPhones, MAX_PHONES, PairingCodes, pairPhone, phoneForToken, revokePhone } from "../src/core/phones.ts";

const human = { kind: "human" as const };
const t0 = new Date("2026-12-15T12:00:00Z");
const later = (ms: number): Date => new Date(t0.getTime() + ms);
const home = (): string => mkdtempSync(path.join(tmpdir(), "zen-phones-"));
const audit = (h: string): string => readdirSync(path.join(h, "audit")).map((f) => readFileSync(path.join(h, "audit", f), "utf8")).join("");
const count = (h: string, action: string): number => (audit(h).match(new RegExp(`"${action.replace(".", "\\.")}"`, "g")) ?? []).length;

describe("paired phones (P6-004)", () => {
  it("pairs once with the live code, finds the phone by token, revokes it, and stores only the hash", () => {
    const h = home();
    const codes = new PairingCodes();
    const { code, expires } = codes.create(h, human, t0);
    assert.match(code, /^\d{8}$/);
    assert.equal(expires, later(CODE_TTL_MS).toISOString());
    const { phone, token } = pairPhone(h, codes, { code, name: "My phone" }, later(1000));
    assert.equal(token.length, 64);
    assert.deepEqual(listPhones(h), [phone]);
    assert.equal(readFileSync(path.join(h, "control", "phones.json"), "utf8").includes(token), false);
    assert.deepEqual(phoneForToken(h, token), phone);
    assert.throws(() => pairPhone(h, codes, { code, name: "Again" }, later(2000)), /wrong, used or late/, "a code works once");
    const revoked = revokePhone(h, human, phone.id, later(3000));
    assert.ok(revoked.revoked);
    assert.equal(phoneForToken(h, token), undefined, "a revoked phone is refused");
    assert.deepEqual(revokePhone(h, human, phone.id), revoked, "twice is a no-op");
    assert.throws(() => revokePhone(h, human, "nope"), /unknown phone/);
    assert.equal(count(h, "phone.pair"), 1);
    assert.equal(count(h, "phone.revoke"), 1);
    assert.equal(count(h, "phone.pair-failed"), 1);
    assert.equal(new AuditLog(h).verify().ok, true);
  });

  it("ends a code after its time and after five wrong tries", () => {
    const h = home();
    const codes = new PairingCodes();
    const { code } = codes.create(h, human, t0);
    const wrong = code === "00000000" ? "11111111" : "00000000";
    for (let i = 0; i < 5; i++) assert.throws(() => pairPhone(h, codes, { code: wrong, name: "p" }, later(1)));
    assert.throws(() => pairPhone(h, codes, { code, name: "p" }, later(2)), /wrong, used or late/, "the right code is dead after five wrong ones");
    const late = codes.create(h, human, later(3)).code;
    assert.throws(() => pairPhone(h, codes, { code: late, name: "p" }, later(CODE_TTL_MS + 4)), /late/);
    assert.equal(count(h, "phone.pair-failed"), 7);
    assert.deepEqual(listPhones(h), []);
  });

  it("refuses a code or a revoke from any source but the human, audited", () => {
    const h = home();
    const codes = new PairingCodes();
    for (const kind of ["agent", "automation", "device"] as const) assert.throws(() => codes.create(h, { kind, id: "x" }, t0), /only the human/);
    const { phone } = pairPhone(h, codes, { code: codes.create(h, human, t0).code, name: "p" }, t0);
    assert.throws(() => revokePhone(h, { kind: "agent" }, phone.id, t0), /only the human/);
    assert.equal(count(h, "phone.refused"), 4);
    assert.equal(listPhones(h)[0]?.revoked, undefined);
  });

  it("holds at most the limit of live phones, and refuses a token of the wrong shape", () => {
    const h = home();
    const codes = new PairingCodes();
    for (let i = 0; i < MAX_PHONES; i++) pairPhone(h, codes, { code: codes.create(h, human, t0).code, name: `p${i}` }, t0);
    assert.throws(() => pairPhone(h, codes, { code: codes.create(h, human, t0).code, name: "one more" }, t0), /at most/);
    assert.equal(phoneForToken(h, "0".repeat(64)), undefined);
    assert.equal(phoneForToken(h, "short"), undefined);
    assert.equal(phoneForToken(h, 42), undefined);
  });
});
