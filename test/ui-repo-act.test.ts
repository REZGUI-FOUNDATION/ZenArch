import assert from "node:assert/strict";
import { test } from "node:test";
import { LOGIN, actBody, actErrorKey, repoAct } from "../ui/src/lib/repo-act.ts";

const answer = (status: number, json: unknown = {}): typeof fetch => (async () => new Response(JSON.stringify(json), { status })) as typeof fetch;

test("repo act: the body is the repo and the act, text trimmed, an empty create body left out", () => {
  assert.deepEqual(actBody("own/agents", { verb: "comment", number: 4, body: "  yes  " }), { repo: "own/agents", verb: "comment", number: 4, body: "yes" });
  assert.deepEqual(actBody("own/agents", { verb: "create", title: " T ", body: "  " }), { repo: "own/agents", verb: "create", title: "T" });
  assert.deepEqual(actBody("own/agents", { verb: "assign", number: 4, login: " bob " }), { repo: "own/agents", verb: "assign", number: 4, login: "bob" });
});

test("repo act: a GitHub login is letters, digits and inner single hyphens, up to 39", () => {
  for (const ok of ["a", "bob-1", "A".repeat(39)]) assert.ok(LOGIN.test(ok), ok);
  for (const bad of ["", "-bob", "bob-", "a--b", "a b", "a/b", "a".repeat(40), "bob\n"]) assert.ok(!LOGIN.test(bad), JSON.stringify(bad));
});

test("repo act: the error words depend on the status", () => {
  assert.equal(actErrorKey(422), "act.refused");
  assert.equal(actErrorKey(502), "act.failed");
  assert.equal(actErrorKey(0), "act.error");
  assert.equal(actErrorKey(500), "act.error");
});

test("repo act: a created Issue gives its link only when it is an Issue of the same repo; failures give the status", async () => {
  const link = "https://github.com/own/agents/issues/9";
  assert.deepEqual(await repoAct("own/agents", { verb: "create", title: "T", body: "" }, answer(200, { outcome: "done", result: { done: true, number: 9, url: link } })), { ok: true, number: 9, url: link });
  assert.deepEqual(await repoAct("own/agents", { verb: "create", title: "T", body: "" }, answer(200, { result: { number: 9, url: "https://evil.example/x" } })), { ok: true, number: 9 });
  assert.deepEqual(await repoAct("own/agents", { verb: "create", title: "T", body: "" }, answer(200, { result: { number: 9, url: "https://github.com/Own/Agents/issues/9" } })), { ok: true, number: 9, url: "https://github.com/Own/Agents/issues/9" });
  assert.deepEqual(await repoAct("own/agents", { verb: "comment", number: 1, body: "x" }, answer(200, { outcome: "done", result: { done: true } })), { ok: true });
  assert.deepEqual(await repoAct("own/agents", { verb: "comment", number: 1, body: "x" }, answer(422, { why: "no" })), { ok: false, status: 422 });
  assert.deepEqual(await repoAct("own/agents", { verb: "comment", number: 1, body: "x" }, answer(502)), { ok: false, status: 502 });
  assert.deepEqual(await repoAct("own/agents", { verb: "label", number: 1, label: "x" }, (async () => { throw new Error("down"); }) as typeof fetch), { ok: false, status: 0 });
});
