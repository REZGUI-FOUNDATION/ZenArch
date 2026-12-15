import assert from "node:assert/strict";
import { test } from "node:test";
import { translate } from "../ui/src/lib/i18n.ts";
import type { Entry } from "../ui/src/lib/inbox.ts";
import type { Ask } from "../ui/src/lib/needs.ts";
import { alertBody, whyNow } from "../ui/src/lib/why-now.ts";

const en = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate("en", k, v);
const ar = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate("ar", k, v);
const decision: Entry = { type: "decision", key: "d:1", waitMs: 180_000, d: { id: "1", ts: "2026-12-15T10:00:00Z", expires: "2026-12-15T10:10:00Z", tool: "Bash", input: "ls" } };
const ask = (a: Partial<Ask>): Ask => ({ key: "s:abc", who: "app", reason: "input", ...a });

test("every Needs-you entry says why now, in one line, with its wait", () => {
  const lines = [
    whyNow(decision, en, "en"),
    whyNow({ type: "ask", key: "s:1", waitMs: 120_000, ask: ask({ reason: "permission", tool: "Write" }) }, en, "en"),
    whyNow({ type: "ask", key: "s:2", waitMs: 30_000, ask: ask({ reason: "elicitation" }) }, en, "en"),
    whyNow({ type: "ask", key: "s:3", ask: ask({ reason: "idle-prompt" }) }, en, "en"),
    whyNow({ type: "ask", key: "h:1", ask: ask({ reason: "step" }) }, en, "en"),
    whyNow({ type: "ask", key: "a:1", ask: ask({ reason: "approvals", where: "Acme", n: 2 }) }, en, "en"),
    whyNow({ type: "ask", key: "s:4", ask: ask({ reason: "permission" }) }, en, "en"),
  ];
  assert.match(lines[0]!, /^Needs a decision: Bash asked for permission 3 .*ago and waits for your answer\.$/);
  assert.match(lines[1]!, /^Needs a decision: Write asked for permission/);
  assert.match(lines[2]!, /question .*ago\.$/);
  assert.equal(lines[3], "Needs a decision: The session stopped and waits for your input.");
  assert.equal(lines[4], "Needs a decision: A task step was handed to you.");
  assert.equal(lines[5], "Needs a decision: Acme waits for your approval.");
  assert.equal(lines[6], "Needs a decision: A tool asks for permission and waits for your answer.");
  for (const l of lines) assert.ok(!l.includes("\n") && !l.includes("{"), l);
  const arabic = whyNow(decision, ar, "ar");
  assert.ok(arabic.startsWith("يحتاج قراراً: طلب Bash إذناً") && !arabic.includes("{"), arabic);
});

test("the notification ends with why now of the newest item", () => {
  assert.equal(alertBody(2, undefined, en, "en"), en("top.waitSome", { n: 2 }));
  assert.equal(alertBody(1, ask({ reason: "permission", tool: "Bash" }), en, "en"), `${en("top.waitSome", { n: 1 })} Why now? Needs a decision: Bash asks for permission and waits for your answer.`);
});
