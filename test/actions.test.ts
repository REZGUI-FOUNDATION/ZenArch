import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTION_KINDS, checkEnvelope, MAX_REPORT, MAX_SUMMARY } from "../src/core/actions.ts";

const agent = { kind: "agent", id: "session:abc" };
const human = { kind: "human" };
const T = "t-0123abcd";
const ok = (v: unknown) => {
  const r = checkEnvelope(v);
  assert.ok(!("error" in r), "error" in r ? r.error : "");
  return r;
};
const bad = (v: unknown, part: string) => {
  const r = checkEnvelope(v);
  assert.ok("error" in r, `expected a refusal for ${JSON.stringify(v).slice(0, 120)}`);
  assert.match(r.error, new RegExp(part));
};

test("the list of kinds is closed", () => {
  assert.deepEqual([...ACTION_KINDS], ["task.create", "task.edit", "task.move", "task.handoff", "task.report", "task.ask", "lock.take", "lock.release", "channel.send", "webhook.send", "task.delegate", "task.review", "claude.connect", "claude.connect-undo", "repair.run", "repair.share", "repo.act", "app.start"]);
  bad({ kind: "task.delete", target: T, params: {}, source: human }, "the kind is one of");
  bad({ kind: "shell.run", target: "", params: {}, source: human }, "the kind is one of");
});

test("the envelope refuses unknown fields, a bad source and non-object params", () => {
  bad({ kind: "task.move", target: T, params: { status: "doing" }, source: human, extra: 1 }, "unknown field: extra");
  bad({ kind: "task.move", target: T, params: { status: "doing" }, source: { kind: "root" } }, "the source is");
  bad({ kind: "task.move", target: T, params: { status: "doing" }, source: { kind: "agent" } }, "names its id");
  bad({ kind: "task.move", target: T, params: { status: "doing" }, source: { kind: "agent", id: "a\nb" } }, "source id");
  bad({ kind: "task.move", target: T, params: { status: "doing" }, source: { kind: "human", as: "x" } }, "only a kind and an id");
  bad({ kind: "task.move", target: T, params: [], source: human }, "params are an object");
  bad(null, "not an object");
});

test("task targets are task ids; a new task has none", () => {
  bad({ kind: "task.move", target: "t-XYZ", params: { status: "doing" }, source: human }, "task id");
  bad({ kind: "task.create", target: T, params: { title: "x" }, source: human }, "no target");
  const r = ok({ kind: "task.create", params: { title: " Write the docs ", status: "ready" }, source: agent });
  assert.deepEqual(r, { kind: "task.create", target: "", params: { title: "Write the docs", status: "ready" }, source: agent });
});

test("task.create and task.edit check the task fields", () => {
  bad({ kind: "task.create", params: {}, source: human }, "the title");
  bad({ kind: "task.create", params: { title: "x", status: "done" }, source: human }, "inbox or ready");
  bad({ kind: "task.create", params: { title: "x", owner: "me" }, source: human }, "unknown field: owner");
  bad({ kind: "task.create", params: { title: "x".repeat(201) }, source: human }, "the title");
  bad({ kind: "task.edit", target: T, params: {}, source: human }, "nothing to change");
  bad({ kind: "task.edit", target: T, params: { status: "done" }, source: human }, "unknown field: status");
  ok({ kind: "task.edit", target: T, params: { goal: "More words", assignee: null }, source: human });
});

test("task.move takes one known status", () => {
  ok({ kind: "task.move", target: T, params: { status: "review" }, source: agent });
  bad({ kind: "task.move", target: T, params: { status: "gone" }, source: agent }, "the status is one of");
  bad({ kind: "task.move", target: T, params: { status: "review", why: "x" }, source: agent }, "unknown field: why");
});

test("task.handoff goes to a new session or a named live one", () => {
  ok({ kind: "task.handoff", target: T, params: { to: "new" }, source: human });
  ok({ kind: "task.handoff", target: T, params: { to: "live", session: "session:abc" }, source: human });
  bad({ kind: "task.handoff", target: T, params: { to: "live" }, source: human }, "session id");
  bad({ kind: "task.handoff", target: T, params: { to: "new", session: "x" }, source: human }, "no session id");
  bad({ kind: "task.handoff", target: T, params: { to: "company" }, source: human }, "new session or a live one");
});

test("task.report bounds the summary, the report and the evidence", () => {
  ok({ kind: "task.report", target: T, params: { summary: "Done.", report: "# Report", evidence: ["src/a.ts", "npm test: 3 pass"] }, source: agent });
  bad({ kind: "task.report", target: T, params: { report: "# Report" }, source: agent }, "the summary");
  bad({ kind: "task.report", target: T, params: { summary: "x".repeat(MAX_SUMMARY + 1) }, source: agent }, "the summary");
  bad({ kind: "task.report", target: T, params: { summary: "ok", report: "x".repeat(MAX_REPORT + 1) }, source: agent }, "the report");
  bad({ kind: "task.report", target: T, params: { summary: "ok", evidence: "a.ts" }, source: agent }, "the evidence");
  bad({ kind: "task.report", target: T, params: { summary: "ok", evidence: ["a\nb"] }, source: agent }, "evidence item");
  bad({ kind: "task.report", target: T, params: { summary: "ok", run: "rm -rf /" }, source: agent }, "unknown field: run");
});

test("task.ask takes one question", () => {
  ok({ kind: "task.ask", target: T, params: { question: "Which branch?" }, source: agent });
  bad({ kind: "task.ask", target: T, params: { question: " " }, source: agent }, "the question");
});

test("locks target an absolute file path and take no params", () => {
  ok({ kind: "lock.take", target: "/home/u/p/src/a.ts", params: {}, source: agent });
  ok({ kind: "lock.release", target: "C:\\work\\a.ts", source: human });
  bad({ kind: "lock.take", target: "src/a.ts", params: {}, source: agent }, "absolute");
  bad({ kind: "lock.take", target: "/a\nb", params: {}, source: agent }, "one line");
  bad({ kind: "lock.take", target: "/a.ts", params: { holder: "other" }, source: agent }, "unknown field: holder");
});
