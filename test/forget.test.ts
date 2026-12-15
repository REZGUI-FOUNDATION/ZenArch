// Milestone M4-G, second half (task P4-049): forgotten data is gone, the rest stays, the audit still verifies.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { appendInbox } from "../src/core/chat.ts";
import { forgetSession } from "../src/core/forget.ts";
import { Journal } from "../src/core/journal.ts";

describe("forget a session (P4-049, milestone M4-G)", () => {
  it("removes the session's lines, chat, decision and status files; keeps the others; audits the forget", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-forget-"));
    const j = new Journal(home);
    for (const s of ["gone", "kept"]) {
      j.append("hook.session-start", { session_id: s, cwd: `/work/${s}` }, { source: "claude-code" });
      j.append("claude-code.entry", { session: s, project: s, file: "x", offset: 0, bytes: 1 }, { source: "claude-code" });
      appendInbox(home, s, `hello ${s}`);
    }
    mkdirSync(path.join(home, "decisions", "pending"), { recursive: true });
    writeFileSync(path.join(home, "decisions", "pending", "a.json"), JSON.stringify({ id: "a", session_id: "gone" }));
    writeFileSync(path.join(home, "decisions", "pending", "b.json"), JSON.stringify({ id: "b", session_id: "kept" }));
    mkdirSync(path.join(home, "sensors", "lines"), { recursive: true });
    writeFileSync(path.join(home, "sensors", "lines", "gone.json"), "{}");
    writeFileSync(path.join(home, "index.db"), "index");
    new AuditLog(home).append({ actor: "test", action: "chat.send", target: "gone" });

    const r = forgetSession(home, "gone");
    assert.deepEqual(r, { journalLines: 2, files: 3 });
    const text = readdirSync(path.join(home, "events")).map((f) => readFileSync(path.join(home, "events", f), "utf8")).join("");
    assert.equal(text.includes('"gone"'), false);
    assert.equal((text.match(/"kept"/g) ?? []).length >= 2, true);
    assert.equal(existsSync(path.join(home, "chat", "gone")), false);
    assert.equal(existsSync(path.join(home, "chat", "kept")), true);
    assert.deepEqual(readdirSync(path.join(home, "decisions", "pending")), ["b.json"]);
    assert.equal(existsSync(path.join(home, "sensors", "lines", "gone.json")), false);
    assert.equal(existsSync(path.join(home, "index.db")), false, "the index rebuilds without it");
    assert.deepEqual(new AuditLog(home).verify(), { ok: true, count: 2 });
  });

  it("refuses a bad session id", () => {
    assert.throws(() => forgetSession(tmpdir(), "../etc"), /invalid session id/);
  });
});
