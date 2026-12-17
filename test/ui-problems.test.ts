import assert from "node:assert/strict";
import { test } from "node:test";
import { ACTIONS as TABLE_ACTIONS, ALL_PROBLEMS, CHAT_CODE, problemOf } from "../src/core/problems.ts";
import { consoleLine, fallbackOf, PANEL_CODE } from "../ui/src/lib/boundary.ts";
import { CHAT_PROBLEM, problemCodeOf } from "../ui/src/lib/error-words.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import type { T } from "../ui/src/lib/i18n.ts";
import { ACTIONS, goOf, labelOf, markSeen, parseProblems, parseProblemsText, toShow } from "../ui/src/lib/problems.ts";
import { errorText, whyOf, whyWords } from "../ui/src/lib/why.ts";

const row = (code: string, over: Record<string, unknown> = {}) => ({ code, level: "weak", action: "retry", count: 1, first: "2026-12-18T10:00:00Z", last: "2026-12-18T10:00:00Z", seen: false, sentence: { en: "Sentence.", ar: "جملة." }, doing: { en: "Doing.", ar: "يعمل." }, ...over });

test("the problem event: good rows kept, broken rows and wrong shapes dropped", () => {
  const list = parseProblems({ v: 1, open: [row("ZEN-DOC-02", { count: 3, part: "control:tasks" }), row("bad"), { code: "ZEN-CORE-01" }, null, row("ZEN-DISK-01", { level: "weird" })] })!;
  assert.deepEqual(list.map((p) => p.code), ["ZEN-DOC-02"]);
  assert.equal(list[0]!.count, 3);
  assert.equal(list[0]!.part, "control:tasks");
  assert.equal(parseProblems({ open: "no" }), undefined);
  assert.equal(parseProblems(null), undefined);
  assert.equal(parseProblemsText("{not json"), undefined);
  assert.equal(parseProblemsText(JSON.stringify({ v: 1, open: [] }))!.length, 0);
});

test("an action word we do not know opens Health; a missing count is one", () => {
  const p = parseProblems({ open: [row("ZEN-DOC-02", { action: "teleport", count: 0 })] })![0]!;
  assert.equal(p.action, "open-health");
  assert.equal(p.count, 1);
});


test("every action of the table has a route, and the ui knows the same words", () => {
  assert.deepEqual([...ACTIONS], [...TABLE_ACTIONS]);
  assert.deepEqual(goOf("none"), { kind: "none" });
  assert.deepEqual(goOf("retry"), { kind: "again" });
  assert.deepEqual(goOf("open-settings"), { kind: "page", hash: "#settings" });
  assert.deepEqual(goOf("open-link-help"), { kind: "page", hash: "#agents" });
  assert.deepEqual(goOf("connect"), { kind: "connect" });
  for (const a of ["open-health", "repair", "restart", "anything-else"]) assert.deepEqual(goOf(a), { kind: "page", hash: "#health" });
  for (const a of TABLE_ACTIONS) {
    const label = `pn.act.${labelOf(a)}` as const;
    assert.notEqual(translate("en", label), label, a);
    assert.notEqual(translate("ar", label), label, a);
  }
});

test("the notice shows unseen problems, the broken first, at most three, and counts the rest", () => {
  const all = parseProblems({ open: [row("ZEN-DOC-02"), row("ZEN-DISK-02", { level: "broken" }), row("ZEN-CAP-01", { seen: true }), row("ZEN-TASK-01"), row("ZEN-UPD-01"), row("ZEN-TG-02", { level: "info" })] })!;
  const { shown, more } = toShow(all);
  assert.equal(shown[0]!.code, "ZEN-DISK-02");
  assert.equal(shown.length, 3);
  assert.equal(more, 2);
  assert.ok(!shown.some((p) => p.seen));
  assert.deepEqual(toShow([]), { shown: [], more: 0 });
});

test("seen: POST with the code, the list comes back; a refusal and an offline PC are said", async () => {
  let sent: { url: string; init: RequestInit } | undefined;
  const ok = (async (url: string, init: RequestInit) => { sent = { url, init }; return new Response(JSON.stringify({ ok: true, v: 1, open: [row("ZEN-TASK-01")] }), { status: 200 }); }) as unknown as typeof fetch;
  const r = await markSeen({ code: "ZEN-DOC-02", part: "control:tasks" }, ok);
  assert.ok(r.ok && r.open.length === 1);
  assert.equal(sent!.url, "/api/problems/seen");
  assert.equal(sent!.init.method, "POST");
  assert.deepEqual(JSON.parse(String(sent!.init.body)), { code: "ZEN-DOC-02", part: "control:tasks" });
  const no = (async () => new Response(JSON.stringify({ error: "no such open problem" }), { status: 404 })) as unknown as typeof fetch;
  assert.deepEqual(await markSeen({ code: "ZEN-DOC-02" }, no), { ok: false, why: "no such open problem" });
  const fault = (async () => new Response(JSON.stringify({ error: "internal", code: "ZEN-CORE-02", ref: "a1b2c3d4" }), { status: 500 })) as unknown as typeof fetch;
  assert.deepEqual(await markSeen({ code: "ZEN-DOC-02" }, fault), { ok: false, why: "ZEN-CORE-02 a1b2c3d4" });
  const bare = (async () => new Response("<html>", { status: 502 })) as unknown as typeof fetch;
  assert.deepEqual(await markSeen({ code: "ZEN-DOC-02" }, bare), { ok: false, why: "HTTP 502" });
  const off = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
  assert.deepEqual(await markSeen({ code: "ZEN-DOC-02" }, off), { ok: false, why: "offline" });
});

test("the boundary fallback: one code of the table, the panel by name, never the message", () => {
  assert.equal(PANEL_CODE, "ZEN-UI-01");
  const p = problemOf(PANEL_CODE)!;
  assert.ok(p, "ZEN-UI-01 is in the table");
  assert.equal(translate("en", "pn.panel"), p.sentence.en);
  assert.equal(translate("ar", "pn.panel"), p.sentence.ar);
  assert.deepEqual(fallbackOf("settings"), { code: "ZEN-UI-01", panel: "settings" });
  assert.equal(fallbackOf("C:\\Users\\me\\secret").panel, "panel");
  const line = consoleLine(fallbackOf("tasks"), new RangeError("C:\\Users\\me\\key.txt"));
  assert.equal(line, "ZEN-UI-01 panel=tasks RangeError");
  assert.ok(!line.includes("key.txt"));
  assert.equal(consoleLine(fallbackOf("tasks"), "text"), "ZEN-UI-01 panel=tasks NonError");
});

test("a failed action says its code: {error, code, ref} becomes words with the code and the ref", () => {
  assert.equal(whyOf(500, { error: "x", code: "ZEN-CORE-02", ref: "ab12cd34" }), "ZEN-CORE-02 ab12cd34");
  assert.equal(whyOf(400, { error: "x", code: "phone-port" }), "phone-port");
  assert.equal(errorText(JSON.stringify({ error: "boom", code: "ZEN-DOC-01", ref: "00ff00ff" })), "ZEN-DOC-01 00ff00ff");
  assert.equal(errorText(JSON.stringify({ error: "short reason" })), "short reason");
  assert.equal(errorText("<html>"), undefined);
  const t: T = (k, v) => translate("en", k, v);
  assert.equal(whyWords("ZEN-CORE-02 ab12cd34", t), "ZenArch hit a fault on the PC (ZEN-CORE-02, reference ab12cd34)");
  assert.equal(whyWords("ZEN-CORE-02", t), "ZenArch hit a fault on the PC (ZEN-CORE-02)");
  assert.equal(whyWords("HTTP 404", t), "it is not there any more");
});

test("the chat error shows its code, and the page's map equals the server's", () => {
  for (const [kind, code] of Object.entries(CHAT_CODE)) assert.equal(CHAT_PROBLEM[kind as keyof typeof CHAT_PROBLEM], code, kind);
  assert.equal(problemCodeOf("key-refused"), "ZEN-CHAT-02");
  assert.equal(problemCodeOf("quota"), "ZEN-CHAT-04");
  assert.equal(problemCodeOf("something-new"), "ZEN-CHAT-09");
  assert.equal(problemCodeOf("needs-key"), undefined);
  assert.equal(problemCodeOf(undefined), undefined);
  assert.ok(Object.values(CHAT_PROBLEM).every((c) => c !== undefined && problemOf(c) !== undefined));
});

test("every sentence of the table can be shown in both languages", () => {
  for (const p of ALL_PROBLEMS) assert.ok(p.sentence.en !== "" && p.sentence.ar !== "" && p.doing.en !== "" && p.doing.ar !== "", p.code);
});
