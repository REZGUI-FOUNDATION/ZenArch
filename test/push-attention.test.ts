// Task P6-008: the attention levels and the quiet hours decide which push goes out (reusing route() and routeAt()).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { ALERT_LEVEL, route } from "../src/core/attention.ts";
import type { Alert, AlertKind } from "../src/core/attention.ts";
import { PairingCodes, pairPhone, setPush } from "../src/core/phones.ts";
import { countPushable, pushable, urgencyOf } from "../src/core/push-attention.ts";
import { DEFAULT_QUIET, readQuiet, routeAt, setQuiet } from "../src/core/quiet-hours.ts";
import type { QuietHours } from "../src/core/quiet-hours.ts";
import { PushWatch, defaultCount } from "../src/server/push-watch.ts";
import { buildEvent, record } from "../src/sensors/observe.mjs";

const human = { kind: "human" } as const;
const alert = (kind: AlertKind): Alert => ({ kind, level: ALERT_LEVEL[kind], why: "x", at: "2026-12-16T10:00:00Z" });
const all = (["deny-list", "secret-written", "permission", "question", "stuck", "quota", "task-done", "backup-done"] as AlertKind[]).map(alert);
const at = (h: number, m = 0) => new Date(2026, 11, 16, h, m);
const night: QuietHours = { on: true, from: "22:00", to: "07:00", passes: "critical" };

describe("which alerts may push (P6-008)", () => {
  it("only the levels that notify push; info and background never do", () => {
    const kinds = pushable(all, { ...DEFAULT_QUIET }, at(12)).map((a) => a.kind).sort();
    assert.deepEqual(kinds, ["deny-list", "permission", "question", "quota", "secret-written", "stuck"]);
  });

  it("in the quiet hours only what route() lets through pushes: critical by default, lower levels when the human chose", () => {
    assert.deepEqual(pushable(all, night, at(23)).map((a) => a.kind).sort(), ["deny-list", "secret-written"]);
    assert.deepEqual(pushable(all, { ...night, passes: "decision" }, at(23)).map((a) => a.kind).sort(), ["deny-list", "permission", "question", "secret-written"]);
    assert.deepEqual(pushable(all, night, at(12)).length, 6, "outside the hours everything that notifies pushes");
    for (const a of all) assert.equal(pushable([a], night, at(23)).length === 1, a.level !== "info" && a.level !== "background" && routeAt(night, a.level, at(23)) === "now" && route(a.level, true, "critical") === "now", a.kind);
  });

  it("the count and the top level; urgency follows the top level", () => {
    assert.deepEqual(countPushable([alert("stuck"), alert("quota")], DEFAULT_QUIET, at(12)), { count: 2, top: "important" });
    assert.deepEqual(countPushable([alert("stuck"), alert("permission")], DEFAULT_QUIET, at(12)), { count: 2, top: "decision" });
    assert.deepEqual(countPushable([alert("secret-written")], night, at(23)), { count: 1, top: "critical" });
    assert.deepEqual(countPushable([alert("task-done")], DEFAULT_QUIET, at(12)), { count: 0 });
    assert.deepEqual([urgencyOf("critical"), urgencyOf("decision"), urgencyOf("important"), urgencyOf(undefined)], ["high", "normal", "low", "normal"]);
  });

  it("a security alert is never held back by the quiet hours, whatever the human chose", () => {
    for (const passes of ["critical", "decision", "important"] as const) assert.equal(pushable([alert("deny-list"), alert("secret-written")], { ...night, passes }, at(3)).length, 2);
  });
});

describe("the watch pushes by those rules (P6-008)", () => {
  const home = () => {
    const h = mkdtempSync(path.join(tmpdir(), "zen-push-attn-"));
    const codes = new PairingCodes();
    const { phone } = pairPhone(h, codes, { code: codes.create(h, human).code, name: "p" });
    setPush(h, phone.id, "https://fcm.googleapis.com/fcm/send/x", new Date());
    return h;
  };

  it("a held-back alert sends nothing in the quiet hours, and one push when the hours end; the urgency is the top level's", async () => {
    const h = home();
    // Two days ahead of the real clock: the event, the fake watch and its audit entries must all stay in front of the
    // real timestamps home() just wrote, or the sitrep window drops the alert and the audit log refuses to go back.
    const day = new Date(Date.now() + 2 * 24 * 3600_000);
    const on = (hour: number, m = 0) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, m);
    record(h, buildEvent(JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "s1", cwd: "/w/site", tool_name: "Bash", tool_input: { command: "ls" } }), false), on(22, 30));
    setQuiet(h, human, night);
    assert.deepEqual(readQuiet(h), night);
    let t = on(23).getTime();
    const urgencies: string[] = [];
    const watch = new PushWatch(h, { post: async (_u, headers) => { urgencies.push(headers["urgency"] ?? ""); return 201; }, now: () => new Date(t) });
    assert.equal(defaultCount(h, on(23)).count, 0, "a permission asks (decision level) and waits for the digest at night");
    assert.equal(await watch.tick(), false);
    t = on(7, 5).getTime() + 24 * 3600_000;
    assert.equal(defaultCount(h, new Date(t)).count >= 1, true, "the same alert may go now");
    assert.equal(await watch.tick(), true, "the digest push");
    assert.deepEqual(urgencies, ["normal"]);
    assert.equal(await watch.tick(), false, "no second push for the same count");
  });

  it("with the quiet hours off, a new alert pushes at once", async () => {
    const h = home();
    const urgencies: string[] = [];
    const watch = new PushWatch(h, { post: async (_u, headers) => { urgencies.push(headers["urgency"] ?? ""); return 201; } });
    assert.equal(await watch.tick(), false, "nothing waits yet");
    record(h, buildEvent(JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "s2", cwd: "/w/site", tool_name: "Bash", tool_input: { command: "ls" } }), false));
    assert.equal(await watch.tick(), true);
    assert.deepEqual(urgencies, ["normal"]);
  });
});
