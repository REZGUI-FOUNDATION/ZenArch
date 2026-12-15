import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createTemplate, readTemplates, runsBetween } from "../src/core/recurring.ts";
import type { Template } from "../src/core/recurring.ts";
import { startServer } from "../src/server/http.ts";
import { tasksRoute } from "../src/server/tasks-route.ts";
import { dayKey, leadingBlanks, monthDays, monthSpan, parseRuns } from "../ui/src/lib/calendar.ts";

const tpl = (id: string, rule: Template["rule"], extra: Partial<Template> = {}): Template => ({ id, fields: { title: id }, rule, timeZone: "UTC", archived: false, last: "2026-01-01T00:00:00Z", ...extra });
const t = (s: string): Date => new Date(s);

test("runsBetween lists the coming runs in the span, sorted, never before now, archived left out", () => {
  const list = [tpl("daily", { every: "day", at: "09:00" }), tpl("monday", { every: "week", at: "08:00", days: [1] }), tpl("gone", { every: "day", at: "10:00" }, { archived: true })];
  const runs = runsBetween(list, t("2026-12-01T00:00:00Z"), t("2027-01-01T00:00:00Z"), t("2026-12-15T09:00:01Z"));
  assert.equal(runs.filter((r) => r.id === "daily").length, 16, "16 to 31 December; the 15th at 09:00 is just past");
  assert.equal(runs[0]?.at, "2026-12-16T09:00:00.000Z");
  assert.deepEqual(runs.filter((r) => r.id === "monday").map((r) => r.at.slice(0, 10)), ["2026-12-21", "2026-12-28"]);
  assert.ok(runs.every((r, i) => i === 0 || (runs[i - 1]?.at ?? "") <= r.at));
  assert.ok(!runs.some((r) => r.id === "gone"));
  assert.equal(runsBetween(list, t("2026-11-01T00:00:00Z"), t("2026-12-01T00:00:00Z"), t("2026-12-15T09:00:00Z")).length, 0, "a past month has no coming runs");
  const fromNow = runsBetween(list, t("2026-12-16T09:00:00Z"), t("2026-12-17T00:00:00Z"), t("2026-12-01T00:00:00Z"));
  assert.equal(fromNow[0]?.at, "2026-12-16T09:00:00.000Z", "a run exactly at from is in the span");
  assert.throws(() => runsBetween(list, t("2026-01-01T00:00:00Z"), t("2026-03-01T00:00:00Z"), t("2026-01-01T00:00:00Z")), RangeError);
});

test("the UI month: local days, runs and created tasks by day, Monday-first blanks", () => {
  const { from, to } = monthSpan(2026, 11);
  assert.equal(dayKey(from), "2026-12-01");
  assert.equal(dayKey(to), "2027-01-01");
  assert.equal(leadingBlanks(new Date(2026, 11, 1)), 1, "1 December 2026 is a Tuesday");
  assert.equal(leadingBlanks(new Date(2026, 10, 30)), 0, "a Monday has no blank");
  const at = new Date(2026, 11, 16, 9, 0).toISOString();
  const created = new Date(2026, 11, 3, 12, 0).toISOString();
  const days = monthDays(2026, 11, [{ id: "r", title: "Daily", at }], [{ id: "a", title: "A", status: "inbox", created, updated: created }, { id: "b", title: "B", status: "inbox", updated: created }]);
  assert.equal(days.length, 31);
  assert.deepEqual(days[15]?.runs.map((r) => r.title), ["Daily"]);
  assert.deepEqual(days[2]?.created.map((c) => c.id), ["a"], "a card with no created time is not placed");
  assert.deepEqual(parseRuns({ runs: [{ id: "x", title: "X", at }, { id: "y", title: "Y", at: "not a time" }, null] }).map((r) => r.id), ["x"]);
  assert.deepEqual(parseRuns("nope"), []);
});

function get(port: number, p: string, method = "GET"): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers: { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" } }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("GET /api/tasks/calendar returns the coming runs; bad spans are refused; nothing is written", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-calendar-"));
  createTemplate(home, { kind: "human" }, { fields: { title: "Daily" }, rule: { every: "day", at: "09:00" }, timeZone: "UTC" });
  const before = JSON.stringify(readTemplates(home));
  const s = await startServer({ home, port: 0, token: "tok", routes: [tasksRoute(home)] });
  try {
    const from = new Date(Date.now() - 86_400_000).toISOString();
    const to = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const ok = await get(s.port, `/api/tasks/calendar?from=${from}&to=${to}`);
    assert.equal(ok.status, 200);
    const runs = (JSON.parse(ok.body) as { runs: { title: string; at: string }[] }).runs;
    assert.ok(runs.length >= 2 && runs.length <= 3, "two or three 09:00 runs in the next three days");
    assert.ok(runs.every((r) => r.title === "Daily" && Date.parse(r.at) > Date.now() - 60_000));
    assert.equal((await get(s.port, `/api/tasks/calendar?from=${to}&to=${from}`)).status, 400);
    assert.equal((await get(s.port, "/api/tasks/calendar?from=x&to=y")).status, 400);
    assert.equal((await get(s.port, "/api/tasks/calendar?from=2026-01-01T00:00:00Z&to=2026-06-01T00:00:00Z")).status, 400, "more than 42 days");
    assert.equal((await get(s.port, `/api/tasks/calendar?from=${from}&to=${to}`, "POST")).status, 405);
    assert.equal(JSON.stringify(readTemplates(home)), before);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});
