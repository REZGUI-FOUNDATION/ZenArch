// Task P6-012: phone access settings and the private-address check.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { addressProblem, DEFAULT_PHONE_PORT, isPrivateAddress, readPhoneSettings, setPhoneSettings } from "../src/core/phone.ts";

const human = { kind: "human" as const };
const at = new Date("2026-12-15T12:00:00Z");
const IFACES = ["127.0.0.1", "::1", "192.168.1.20", "100.101.102.103", "fd7a:115c:a1e0::1", "203.0.113.9", "fe80::1"];
const home = (): string => mkdtempSync(path.join(tmpdir(), "zen-phone-"));
const audit = (h: string): string => readdirSync(path.join(h, "audit")).map((f) => readFileSync(path.join(h, "audit", f), "utf8")).join("");

describe("phone access settings (P6-012)", () => {
  it("knows private addresses", () => {
    for (const a of ["10.1.2.3", "172.16.0.1", "172.31.255.254", "192.168.0.1", "100.64.0.1", "100.127.255.1", "fd00::1", "fc00::2"]) assert.equal(isPrivateAddress(a), true, a);
    for (const a of ["127.0.0.1", "0.0.0.0", "::", "::1", "169.254.1.1", "fe80::1", "fe80::1%eth0", "8.8.8.8", "172.32.0.1", "100.128.0.1", "2001:db8::1", "localhost", ""]) assert.equal(isPrivateAddress(a), false, a);
  });

  it("allows only a private address that an interface has now", () => {
    assert.equal(addressProblem("192.168.1.20", IFACES), undefined);
    assert.equal(addressProblem("fd7a:115c:a1e0::1", IFACES), undefined);
    assert.match(addressProblem("127.0.0.1", IFACES) ?? "", /private-network/);
    assert.match(addressProblem("203.0.113.9", IFACES) ?? "", /private-network/);
    assert.match(addressProblem("0.0.0.0", IFACES) ?? "", /private-network/);
    assert.match(addressProblem("10.0.0.5", IFACES) ?? "", /no network interface/);
    assert.match(addressProblem("phone.local", IFACES) ?? "", /not an IP/);
  });

  it("is off by default, and the human turns it on and off, audited", () => {
    const h = home();
    assert.deepEqual(readPhoneSettings(h), { on: false, port: DEFAULT_PHONE_PORT });
    const on = setPhoneSettings(h, human, { on: true, address: "192.168.1.20" }, IFACES, at);
    assert.deepEqual(on, { on: true, address: "192.168.1.20", port: DEFAULT_PHONE_PORT });
    assert.deepEqual(readPhoneSettings(h), on);
    const off = setPhoneSettings(h, human, { on: false }, IFACES, at);
    assert.deepEqual(off, { on: false, address: "192.168.1.20", port: DEFAULT_PHONE_PORT });
    assert.equal((audit(h).match(/"phone\.settings"/g) ?? []).length, 2);
    assert.equal(new AuditLog(h).verify().ok, true);
  });

  it("refuses a bad change and any source but the human, and audits each refusal", () => {
    const h = home();
    assert.throws(() => setPhoneSettings(h, human, { on: true }, IFACES, at), /not an IP/);
    assert.throws(() => setPhoneSettings(h, human, { on: true, address: "127.0.0.1" }, IFACES, at), /private-network/);
    assert.throws(() => setPhoneSettings(h, human, { port: 80 }, IFACES, at), /1024/);
    assert.throws(() => setPhoneSettings(h, human, { on: "yes" }, IFACES, at), /true or false/);
    for (const kind of ["agent", "automation", "device"] as const) {
      assert.throws(() => setPhoneSettings(h, { kind, id: "x" }, { on: true, address: "192.168.1.20" }, IFACES, at), /only the human/);
    }
    assert.deepEqual(readPhoneSettings(h), { on: false, port: DEFAULT_PHONE_PORT });
    assert.equal((audit(h).match(/"phone\.refused"/g) ?? []).length, 7);
  });

  it("reads a hand-edited document as off, and a damaged one as an error (P4-064)", () => {
    const h = home();
    setPhoneSettings(h, human, { on: true, address: "192.168.1.20", port: 4000 }, IFACES, at);
    const file = path.join(h, "control", "phone.json");
    writeFileSync(file, JSON.stringify({ v: 1, on: true, address: "8.8.8.8", port: 4000 }));
    assert.deepEqual(readPhoneSettings(h), { on: false, port: 4000 });
    writeFileSync(file, "{broken");
    assert.throws(() => readPhoneSettings(h), /damaged/);
  });
});
