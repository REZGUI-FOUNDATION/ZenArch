import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createAgentsRepoPlugin } from "../src/adapters/agents-repo/plugin.ts";
import { AgentsRepoReader } from "../src/adapters/agents-repo/read.ts";
import { MAX_REPOS, readAgentsRepos, saveAgentsRepos } from "../src/core/agents-repos.ts";
import type { Gh, GhResult } from "../src/core/repair/share-gh.ts";
import { agentsRepoRoute } from "../src/server/agents-repo-route.ts";
import { startServer } from "../src/server/http.ts";

const REG = "| Agent | Role | Status | Reaches | Card |\n|---|---|---|---|---|\n| Claude Code | lead | registered 2026-12-18 | GitHub | [card](agents/claude-code.md) |\n";
const CARD = "---\nname: claude-code\ndisplay_name: Claude Code\nplatform: cli\nlast_seen: 2026-12-18\ninterval: every 60 min\nlistens: yes\n---\n## Access\n| Resource | Read | Write | Status | Tested on |\n|---|---|---|---|---|\n| GitHub | yes | yes | verified | 2026-12-18 |\n";
const KANBAN = "# Kanban — alpha\n\n## To claim\n\n### T-01 First thing\n- From: a  To: b\n- Updated: 2026-12-18\n";
const DOMAINS = "| Domain | Scope | Owner | Executors | Reports to | Notes |\n|---|---|---|---|---|---|\n| Testing | lab | Atlas | Nova, Orion | Atlas | |\n| Website | shared | Nova | all | Atlas | |\n";
const FILES: Record<string, string> = { "REGISTRY.md": REG, "DOMAINS.md": DOMAINS, "agents/claude-code.md": CARD, "agents/_TEMPLATE.md": "---\n---\n", "missions/alpha/kanban.md": KANBAN };
const ISSUES = [
  { number: 7, title: "Decide X", html_url: "https://github.com/o/r/issues/7", created_at: "2026-12-18T10:00:00Z", user: { login: "bob" }, body: "SECRET-BODY", labels: [{ name: "ready" }, { name: "needs-board" }], assignees: [{ login: "nova" }] },
  { number: 8, title: "A pull", html_url: "https://github.com/o/r/pull/8", created_at: "2026-12-18T10:00:00Z", user: { login: "bob" }, pull_request: {} },
  { number: 9, title: "Off site", html_url: "https://evil.example/o/r/issues/9", created_at: "2026-12-18T10:00:00Z", user: { login: "bob" } },
];

/** A fake `gh`: records every argument list. `state.sha` is the tree sha it reports; `state.fail` makes every call fail. */
function fake(opts: { fail?: GhResult["code"]; failFiles?: boolean } = {}) {
  const calls: string[][] = [];
  const state: { sha: string; fail: GhResult["code"] | undefined; failLabel?: string | undefined } = { sha: "s1", fail: opts.fail };
  const gh: Gh = async (args) => {
    calls.push(args);
    if (state.fail !== undefined) return { code: state.fail, out: "" };
    const endpoint = args[args.length - 1]!;
    if (endpoint.includes("/git/trees/")) return { code: 0, out: JSON.stringify({ sha: state.sha, tree: Object.keys(FILES).map((p) => ({ path: p, size: 10 })).concat([{ path: "agents/../x.md", size: 1 }, { path: "other/secret.md", size: 1 }]) }) };
    if (endpoint.includes("/contents/")) return opts.failFiles ? { code: 1, out: "" } : { code: 0, out: FILES[endpoint.split("/contents/")[1]!] ?? "" };
    if (endpoint.includes("/issues?") && state.failLabel !== undefined && endpoint.includes(`labels=${state.failLabel}&`)) return { code: 1, out: "" };
    if (endpoint.includes("/issues?")) return { code: 0, out: JSON.stringify(ISSUES) };
    return { code: 1, out: "" };
  };
  return { gh, calls, state };
}
const fetched = (calls: string[][]) => calls.filter((c) => c[c.length - 1]!.includes("/contents/")).map((c) => c[c.length - 1]!.split("/contents/")[1]);

test("tree, files and Issues become one view; templates, odd paths, pull requests and off-site links are dropped", async () => {
  const f = fake();
  const v = await new AgentsRepoReader(f.gh, () => new Date("2026-12-18T12:00:00Z")).read("o/r");
  assert.equal(v.state, "ok");
  assert.equal(v.readAt, "2026-12-18T12:00:00.000Z");
  assert.deepEqual(v.agents.map((a) => a.key), ["Claude Code"]);
  assert.equal(v.agents[0]?.fromCard?.access[0]?.status, "verified");
  assert.deepEqual(v.missions.map((m) => [m.path, m.tasks.map((t) => t.id)]), [["missions/alpha/kanban.md", ["T-01"]]]);
  assert.deepEqual(v.needsBoard, [{ number: 7, title: "Decide X", url: "https://github.com/o/r/issues/7", createdAt: "2026-12-18T10:00:00Z", author: "bob" }]);
  assert.deepEqual(v.fetchLocal.map((i) => i.number), [7]);
  const rich = { number: 7, title: "Decide X", url: "https://github.com/o/r/issues/7", createdAt: "2026-12-18T10:00:00Z", author: "bob", labels: ["ready", "needs-board"], assignees: ["nova"] };
  assert.deepEqual(v.ready, [rich]);
  assert.deepEqual(v.proposals, [rich]);
  assert.ok(!JSON.stringify(v).includes("SECRET-BODY"));
  assert.deepEqual(v.domains.map((d) => [d.domain, d.executors]), [["Testing", ["Nova", "Orion"]], ["Website", "all"]]);
  assert.deepEqual(fetched(f.calls).sort(), ["DOMAINS.md", "REGISTRY.md", "agents/claude-code.md", "missions/alpha/kanban.md"]);
});

test("the argument lists have only the allowed shapes", async () => {
  const f = fake();
  await new AgentsRepoReader(f.gh).read("o/r");
  const shapes = [
    /^api --method GET --jq .+ repos\/o\/r\/git\/trees\/HEAD\?recursive=1$/,
    /^api --method GET -H Accept: application\/vnd\.github\.raw repos\/o\/r\/contents\/(REGISTRY\.md|DOMAINS\.md|agents\/[\w.-]+\.md|missions\/[\w-]+\/kanban\.md)$/,
    /^api --method GET --jq .+ repos\/o\/r\/issues\?labels=needs-board&state=open&per_page=50$/,
    /^api --method GET --jq .+ repos\/o\/r\/issues\?labels=(fetch-local|ready|proposal)&state=open&per_page=50$/,
  ];
  assert.equal(f.calls.length, 9);
  for (const c of f.calls) assert.ok(shapes.some((s) => s.test(c.join(" "))), c.join(" "));
});

test("the same tree sha: no file is fetched again; a new sha reads them again", async () => {
  const f = fake();
  const r = new AgentsRepoReader(f.gh);
  await r.read("o/r");
  const first = fetched(f.calls).length;
  const again = await r.read("o/r");
  assert.equal(fetched(f.calls).length, first);
  assert.equal(again.agents.length, 1);
  assert.equal(again.domains.length, 2);
  assert.equal(again.needsBoard.length, 1);
  f.state.sha = "s2";
  await r.read("o/r");
  assert.equal(fetched(f.calls).length, first * 2);
});

test("no gh, not signed in, and a failure that keeps the last good data", async () => {
  const f = fake();
  const r = new AgentsRepoReader(f.gh);
  assert.equal((await r.read("o/r")).state, "ok");
  f.state.fail = 1;
  const lost = await r.read("o/r");
  assert.equal(lost.state, "lost");
  assert.equal(lost.agents.length, 1);
  assert.equal(lost.needsBoard.length, 1);
  f.state.fail = 4;
  assert.equal((await r.read("o/r")).state, "not-signed-in");
  f.state.fail = "missing";
  assert.equal((await r.read("o/r")).state, "no-gh");
  f.state.fail = undefined;
  assert.equal((await r.read("o/r")).state, "ok");
  assert.equal((await new AgentsRepoReader(fake({ fail: "missing" }).gh).read("o/r")).state, "no-gh");
  assert.equal((await new AgentsRepoReader(fake({ fail: "lost" }).gh).read("o/r")).state, "lost");
});

test("a failed label read keeps the last good list and adds one note; the others stay fresh", async () => {
  const f = fake();
  const r = new AgentsRepoReader(f.gh);
  assert.equal((await r.read("o/r")).ready.length, 1);
  f.state.failLabel = "ready";
  const v = await r.read("o/r");
  assert.equal(v.ready.length, 1);
  assert.equal(v.proposals.length, 1);
  assert.deepEqual(v.notes.filter((n) => n.startsWith("Issues")), ["Issues of the labels ready and proposal could not be read"]);
  f.state.failLabel = undefined;
  assert.deepEqual((await r.read("o/r")).notes, []);
});

test("a file that cannot be read is noted and tried again next time", async () => {
  const f = fake({ failFiles: true });
  const r = new AgentsRepoReader(f.gh);
  const v = await r.read("o/r");
  assert.equal(v.state, "ok");
  assert.ok(v.notes.some((n) => /could not be read/.test(n)));
  const before = fetched(f.calls).length;
  await r.read("o/r");
  assert.ok(fetched(f.calls).length > before);
});

test("the config: a bad name is ignored, none by default, at most ten, and nothing is written", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-agrepo-"));
  try {
    assert.deepEqual(readAgentsRepos(home).repos, []);
    mkdirSync(path.join(home, "control"));
    const names = ["o/r", "bad name/x", "../etc/passwd", "o/r", 5, ...Array.from({ length: 12 }, (_, i) => `o/r${i}`)];
    writeFileSync(path.join(home, "control", "agents-repos.json"), JSON.stringify({ repos: names }));
    const c = readAgentsRepos(home);
    assert.equal(c.repos.length, 10);
    assert.ok(!c.repos.some((x) => x.includes("..") || x.includes(" ")));
    writeFileSync(path.join(home, "control", "agents-repos.json"), JSON.stringify({ repos: ["o/r", "bad name/x"] }));
    const f = fake();
    const views = await createAgentsRepoPlugin({ home, gh: f.gh }).refresh();
    assert.deepEqual(views.map((v) => v.repo), ["o/r"]);
    assert.ok(f.calls.every((c) => c.join(" ").includes("repos/o/r/")));
    assert.deepEqual(readdirSync(home), ["control"], "no file but the config");
    assert.deepEqual(readdirSync(path.join(home, "control")), ["agents-repos.json"]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("GET /api/agents-repo and POST /api/agents-repo/refresh", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-agrepo-"));
  mkdirSync(path.join(home, "control"));
  writeFileSync(path.join(home, "control", "agents-repos.json"), JSON.stringify({ repos: ["o/r"] }));
  const p = createAgentsRepoPlugin({ home, gh: fake().gh });
  const s = await startServer({ home, port: 0, token: "tok", routes: [agentsRepoRoute(p, { home, now: () => new Date("2026-12-19T09:00:00Z") })] });
  const call = (method: string, url: string, body?: unknown): Promise<{ status: number; json: { repos?: { repo: string; state: string; agents: { key: string; health: string }[] }[] } }> => new Promise((resolve, reject) => {
    const headers = { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin" };
    const req = request({ host: "127.0.0.1", port: s.port, path: url, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: out.startsWith("{") ? JSON.parse(out) : {} })); // the gate answers a wrong method in plain text
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  try {
    assert.deepEqual((await call("GET", "/api/agents-repo")).json, { repos: [], names: ["o/r"], notes: [], alerts: { on: false, state: "off", paired: 0, ready: 0 } });
    const r = await call("POST", "/api/agents-repo/refresh", {});
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.repos?.map((v) => [v.repo, v.state]), [["o/r", "ok"]]);
    assert.equal((await call("GET", "/api/agents-repo")).json.repos?.length, 1);
    assert.deepEqual((await call("GET", "/api/agents-repo")).json.repos?.[0]?.agents.map((a) => [a.key, a.health]), [["Claude Code", "ok"]]);
    assert.equal((await call("POST", "/api/agents-repo")).status, 405);
    assert.equal((await call("GET", "/api/agents-repo/refresh")).status, 405);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("saveAgentsRepos: valid names saved and audited without content; invalid, cap and non-human refused", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-agrepo-"));
  const human = { kind: "human", id: "board" } as const;
  try {
    assert.deepEqual(saveAgentsRepos(home, human, ["o/r", "o/r", "a-b/c.d"]), ["o/r", "a-b/c.d"]);
    assert.deepEqual(readAgentsRepos(home), { repos: ["o/r", "a-b/c.d"], notes: [] });
    assert.throws(() => saveAgentsRepos(home, human, ["o/r", "not a repo"]), /owner\/name/);
    assert.throws(() => saveAgentsRepos(home, human, "o/r"), /owner\/name/);
    assert.throws(() => saveAgentsRepos(home, human, Array.from({ length: MAX_REPOS + 1 }, (_, i) => `o/r${i}`)), /at most/);
    assert.throws(() => saveAgentsRepos(home, { kind: "agent", id: "x" }, ["o/z"]), /human/);
    assert.deepEqual(readAgentsRepos(home).repos, ["o/r", "a-b/c.d"], "a refused change leaves the list");
    const audit = readFileSync(path.join(home, "audit", readdirSync(path.join(home, "audit"))[0]!), "utf8");
    assert.match(audit, /agents-repos\.save/);
    assert.match(audit, /agents-repos\.refused/);
    assert.ok(!audit.includes("not a repo"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("POST /api/agents-repo/repos saves the names, refreshes, and refuses a bad name", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-agrepo-"));
  const p = createAgentsRepoPlugin({ home, gh: fake().gh });
  const s = await startServer({ home, port: 0, token: "tok", routes: [agentsRepoRoute(p, { home })] });
  const call = (url: string, body: unknown): Promise<{ status: number; json: { repos?: { repo: string }[]; names?: string[] } }> => new Promise((resolve, reject) => {
    const headers = { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin" };
    const req = request({ host: "127.0.0.1", port: s.port, path: url, method: "POST", headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: out.startsWith("{") ? JSON.parse(out) : {} }));
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
  try {
    const ok = await call("/api/agents-repo/repos", { repos: ["o/r"] });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.json.names, ["o/r"]);
    assert.deepEqual(ok.json.repos?.map((v) => v.repo), ["o/r"], "saving triggers a read");
    assert.equal((await call("/api/agents-repo/repos", { repos: ["x"] })).status, 400);
    assert.deepEqual(readAgentsRepos(home).repos, ["o/r"]);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("Issues are kept when GitHub writes the repo in another letter case", async () => {
  const f = fake();
  assert.equal((await new AgentsRepoReader(f.gh).read("O/R")).needsBoard.length, 1);
});

test("an unchanged truncated tree keeps one note, not one more on each read", async () => {
  const f = fake();
  const gh: Gh = async (args) => {
    const r = await f.gh(args);
    return args[args.length - 1]!.includes("/git/trees/") ? { ...r, out: JSON.stringify({ ...(JSON.parse(r.out) as object), truncated: true }) } : r;
  };
  const reader = new AgentsRepoReader(gh);
  for (let i = 0; i < 3; i++) await reader.read("o/r");
  assert.equal((await reader.read("o/r")).notes.filter((n) => n.includes("too big")).length, 1);
});

test("a refresh asked while a read runs gets one more read, which sees a repo saved meanwhile", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-agrepo-"));
  try {
    saveAgentsRepos(home, { kind: "human", id: "board" }, ["o/r"]);
    const f = fake();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const gh: Gh = async (args) => { await gate; return f.gh(args); };
    const p = createAgentsRepoPlugin({ home, gh });
    const first = p.refresh();
    saveAgentsRepos(home, { kind: "human", id: "board" }, ["o/r", "o/two"]);
    const second = p.refresh(), third = p.refresh();
    release();
    assert.deepEqual((await first).map((v) => v.repo), ["o/r"]);
    assert.deepEqual((await second).map((v) => v.repo), ["o/r", "o/two"]);
    assert.equal(await third, await second, "asks during one read share the next read");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
