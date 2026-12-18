// P5-068: the action `repo.act` and POST /api/agents-repo/act, with a fake `gh`.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { createAgentsRepoPlugin } from "../src/adapters/agents-repo/plugin.ts";
import { checkEnvelope } from "../src/core/actions.ts";
import type { Gh } from "../src/core/repair/share-gh.ts";
import { agentsRepoRoute } from "../src/server/agents-repo-route.ts";
import { startServer } from "../src/server/http.ts";

const SECRET = "SECRET-TEXT-9f3";
const fakeGh = (code: 0 | 1 = 0) => {
  const calls: { args: string[]; input: string | undefined }[] = [];
  const gh: Gh = async (args, input) => {
    calls.push({ args, input });
    return { code, out: JSON.stringify({ number: 12, html_url: "https://github.com/o/r/issues/12" }) };
  };
  return { gh, calls };
};

async function withServer(gh: Gh, run: (post: (body: unknown) => Promise<{ status: number; json: Record<string, unknown> }>, home: string) => Promise<void>): Promise<void> {
  const home = mkdtempSync(path.join(tmpdir(), "zen-repoact-"));
  mkdirSync(path.join(home, "control"));
  writeFileSync(path.join(home, "control", "agents-repos.json"), JSON.stringify({ repos: ["o/r"] }));
  const plugin = createAgentsRepoPlugin({ home, gh: async () => ({ code: 1, out: "" }) });
  const s = await startServer({ home, port: 0, token: "tok", routes: [agentsRepoRoute(plugin, { home, gh })] });
  const post = (body: unknown): Promise<{ status: number; json: Record<string, unknown> }> => new Promise((resolve, reject) => {
    const headers = { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin" };
    const req = request({ host: "127.0.0.1", port: s.port, path: "/api/agents-repo/act", method: "POST", headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(out) as Record<string, unknown> }));
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
  try {
    await run(post, home);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
}

test("each verb builds its endpoint, with the text on stdin only", async () => {
  const f = fakeGh();
  await withServer(f.gh, async (post) => {
    const r = await post({ repo: "o/r", verb: "create", title: "A task", body: SECRET });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json["result"], { done: true, number: 12, url: "https://github.com/o/r/issues/12" });
    assert.equal((await post({ repo: "o/r", verb: "comment", number: 5, body: SECRET })).status, 200);
    assert.equal((await post({ repo: "o/r", verb: "assign", number: 5, login: "bob-1" })).status, 200);
    assert.equal((await post({ repo: "o/r", verb: "label", number: 5, label: "ready" })).status, 200);
    assert.equal((await post({ repo: "o/r", verb: "label", number: 5, label: "needs-board", remove: true })).status, 200);
  });
  const api = (m: string, p: string, ...more: string[]) => ["api", "--method", m, p, ...more];
  assert.deepEqual(f.calls.map((c) => c.args), [
    api("POST", "repos/o/r/issues", "--input", "-"), api("POST", "repos/o/r/issues/5/comments", "--input", "-"), api("POST", "repos/o/r/issues/5/assignees", "--input", "-"),
    api("POST", "repos/o/r/issues/5/labels", "--input", "-"), api("DELETE", "repos/o/r/issues/5/labels/needs-board"),
  ]);
  assert.deepEqual(JSON.parse(f.calls[0]!.input!), { title: "A task", body: SECRET, labels: ["ready"] });
  assert.deepEqual(JSON.parse(f.calls[2]!.input!), { assignees: ["bob-1"] });
  assert.deepEqual(JSON.parse(f.calls[3]!.input!), { labels: ["ready"] });
  assert.equal(f.calls[4]!.input, undefined);
  assert.ok(f.calls.every((c) => !c.args.join(" ").includes(SECRET)));
});

test("an unconfigured repo and bad params are refused, gh never runs", async () => {
  const f = fakeGh();
  await withServer(f.gh, async (post) => {
    assert.equal((await post({ repo: "x/y", verb: "comment", number: 1, body: "hi" })).status, 422);
    assert.equal((await post({ verb: "comment", number: 1, body: "hi" })).status, 422);
    for (const bad of [{ verb: "delete", number: 1 }, { verb: "comment", number: 0, body: "x" }, { verb: "comment", number: 1 }, { verb: "comment", number: 1, body: "x".repeat(4001) }, { verb: "comment", number: 1, body: "x", login: "bob" },
      { verb: "create", title: "a\nb", body: "x" }, { verb: "assign", number: 1, login: "-bad" }, { verb: "assign", number: 1, login: "a/b" }, { verb: "label", number: 1, label: "other" }, { verb: "label", number: 1, label: "ready", extra: 1 }]) {
      assert.equal((await post({ repo: "o/r", ...bad })).status, 422, JSON.stringify(bad));
    }
  });
  assert.equal(f.calls.length, 0);
});

test("a failing gh is a 502, and an agent source is refused", async () => {
  const f = fakeGh(1);
  await withServer(f.gh, async (post) => {
    const r = await post({ repo: "o/r", verb: "comment", number: 1, body: "hi" });
    assert.equal(r.status, 502);
    assert.equal(r.json["outcome"], "failed");
  });
  assert.deepEqual(checkEnvelope({ kind: "repo.act", target: "not a repo", params: { verb: "comment" }, source: { kind: "human" } }), { error: "the target is a repo as owner/name" });
  const { requestAction } = await import("../src/core/request-action.ts");
  const home = mkdtempSync(path.join(tmpdir(), "zen-repoact-"));
  try {
    mkdirSync(path.join(home, "control"));
    writeFileSync(path.join(home, "control", "agents-repos.json"), JSON.stringify({ repos: ["o/r"] }));
    const out = await requestAction({ kind: "repo.act", target: "o/r", params: { verb: "comment", number: 1, body: "x" }, source: { kind: "agent", id: "session:a" } }, { home, handlers: { "repo.act": () => assert.fail("must not run") } });
    assert.equal(out.outcome, "refused");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the audit has the kind, repo, verb, number, label and login, never the text", async () => {
  const f = fakeGh();
  await withServer(f.gh, async (post, home) => {
    await post({ repo: "o/r", verb: "create", title: `T-${SECRET}`, body: SECRET });
    await post({ repo: "o/r", verb: "label", number: 7, label: "proposal" });
    await post({ repo: "o/r", verb: "assign", number: 7, login: "bob" });
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.ok(!audit.includes(SECRET));
    const lines = audit.trim().split("\n").map((l) => JSON.parse(l) as { action: string; target: string; detail: Record<string, unknown> }).filter((l) => l.action === "action.allow");
    assert.equal(lines.length, 3);
    assert.deepEqual([lines[1]!.target, lines[1]!.detail["kind"], lines[1]!.detail["verb"], lines[1]!.detail["number"], lines[1]!.detail["label"]], ["o/r", "repo.act", "label", 7, "proposal"]);
    assert.equal(lines[2]!.detail["login"], "bob");
  });
});

test("a new ready task with only a title is made with an empty body; the link keeps GitHub's letter case", async () => {
  const calls: { args: string[]; input: string | undefined }[] = [];
  const gh: Gh = async (args, input) => {
    calls.push({ args, input });
    return { code: 0, out: JSON.stringify({ number: 3, html_url: "https://github.com/O/R/issues/3" }) };
  };
  await withServer(gh, async (post) => {
    const r = await post({ repo: "o/r", verb: "create", title: "Only a title" });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json["result"], { done: true, number: 3, url: "https://github.com/O/R/issues/3" });
  });
  assert.deepEqual(JSON.parse(calls[0]!.input!), { title: "Only a title", body: "", labels: ["ready"] });
});
