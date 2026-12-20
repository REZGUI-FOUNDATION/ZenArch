import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { Journal } from "../src/core/journal.ts";
import { auditSecretsWritten, type Places } from "../src/core/secrets-audit.ts";

test("after a failed audit each entry is still audited exactly once (#790)", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-secaudit-once-"));
  try {
    const journal = new Journal(home);
    const now = new Date();
    for (const name of ["r1", "r2"]) journal.append("secret.written", { session_id: "s", file_path: `/w/${name}`, kinds: ["k"] }, { at: now });
    const told: string[] = [];
    let fail = true;
    const audit = (e: { target?: string }) => {
      if (fail && e.target === "r2") throw new Error("audit log busy");
      told.push(e.target ?? "");
    };
    const places: Places = new Map();
    assert.throws(() => auditSecretsWritten(home, now, audit, places), /audit log busy/);
    fail = false;
    assert.equal(auditSecretsWritten(home, now, audit, places), 1);
    assert.deepEqual(told, ["r1", "r2"]);
    assert.equal(auditSecretsWritten(home, now, audit, new Map()), 0, "also after a restart");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
