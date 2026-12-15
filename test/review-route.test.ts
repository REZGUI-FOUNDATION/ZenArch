import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { saveReviewOnce } from "../src/core/review-store.ts";
import { startServer } from "../src/server/http.ts";
import { reviewRoute } from "../src/server/review-route.ts";

const auth = { headers: { "x-zenarch-token": "tok" } };

test("GET /api/review builds the review and saves it once per local day", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-review-"));
  new AuditLog(home).append({ actor: "board", action: "decision.answer", target: "d1", detail: { behavior: "deny", tool: "Bash", session: "s1" } });
  // The window ends at the route's clock: read it only after the entry is written.
  let at = new Date(Date.now() + 1000);
  const s = await startServer({ home, port: 0, token: "tok", routes: [reviewRoute(home, () => at)] });
  try {
    const base = `http://127.0.0.1:${s.port}/api/review`;
    assert.equal((await fetch(base)).status, 401);
    const first = (await (await fetch(base, auth)).json()) as { review: { day: string; decisions: unknown[] }; markdown: string; saved: boolean };
    assert.equal(first.saved, true);
    assert.equal(first.review.decisions.length, 1);
    assert.ok(first.markdown.includes("- Denied Bash (s1) at "));
    const file = path.join(home, "reviews", `${first.review.day}.md`);
    assert.equal(readFileSync(file, "utf8"), first.markdown);
    if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
    at = new Date(at.getTime() + 1000);
    const second = (await (await fetch(base, auth)).json()) as { saved: boolean };
    assert.equal(second.saved, false, "the morning file is kept");
    assert.equal((await fetch(base, { ...auth, method: "POST" })).status, 405);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("saveReviewOnce takes only a day name", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-review-"));
  try {
    assert.throws(() => saveReviewOnce(home, "../x", "# x"));
    assert.equal(saveReviewOnce(home, "2026-12-15", "# a"), true);
    assert.equal(saveReviewOnce(home, "2026-12-15", "# b"), false);
    assert.equal(readFileSync(path.join(home, "reviews", "2026-12-15.md"), "utf8"), "# a");
    assert.ok(!existsSync(path.join(home, "reviews", "x.md")));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
