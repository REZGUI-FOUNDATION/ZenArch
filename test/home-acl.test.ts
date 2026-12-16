import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { homeAccess } from "../src/cli/doctor.ts";
import { otherReaders, readHomeAcl, sidLabel } from "../src/core/home-acl.ts";

const me = "S-1-5-21-1-2-3-1001";

test("only the user, SYSTEM, Administrators and the owner may read; SIDs, never names", () => {
  const privateHome = `O:${me}G:${me}D:PAI(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FA;;;${me})(A;OICIIO;GA;;;CO)`;
  assert.deepEqual(otherReaders(privateHome, me), []);
  const shared = `O:BAG:DUD:AI(A;OICIID;0x1200a9;;;BU)(A;OICIID;FA;;;S-1-5-21-1-2-3-1002)(A;;FW;;;WD)(D;OICI;FA;;;AU)(A;OICIID;0x1301bf;;;AU)`;
  assert.deepEqual(otherReaders(shared, me), ["S-1-5-11", "S-1-5-21-1-2-3-1002", "S-1-5-32-545"], "write-only Everyone and the deny entry do not count");
  assert.deepEqual(otherReaders(`D:(A;;GR;;;WD)S:(AU;SA;FA;;;WD)`, me), ["S-1-1-0"], "the audit part (S:) is not read");
  assert.deepEqual(otherReaders("no acl", me), []);
  assert.equal(sidLabel("S-1-1-0"), "Everyone (S-1-1-0)");
  assert.equal(sidLabel(me), me);
});

test("doctor warns only on Windows, and only when someone else may read", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-acl-"));
  try {
    const shared = homeAccess(home, () => ({ ok: true, others: ["S-1-5-32-545"] }));
    const unread = homeAccess(home, () => ({ ok: false, why: "icacls exited with 1" }));
    if (process.platform !== "win32") {
      assert.equal(shared, undefined);
      assert.deepEqual(readHomeAcl(home), { ok: false, why: "only on Windows" });
      return;
    }
    assert.equal(shared?.ok, false);
    assert.match(shared?.detail ?? "", /Users \(S-1-5-32-545\)/);
    assert.deepEqual([unread?.ok, unread?.detail], [true, "not checked: icacls exited with 1"]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("on Windows: icacls and whoami read a real folder, and a grant to Everyone is seen", { skip: process.platform !== "win32" }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zen-acl-"));
  try {
    const before = readHomeAcl(dir);
    assert.equal(before.ok, true, JSON.stringify(before));
    // A test folder only: the grant uses the SID form (*S-1-1-0), so it works in any language of Windows.
    assert.equal(spawnSync("icacls", [dir, "/grant", "*S-1-1-0:(R)"], { windowsHide: true }).status, 0);
    const after = readHomeAcl(dir);
    assert.ok(after.ok && after.others.includes("S-1-1-0"), JSON.stringify(after));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
