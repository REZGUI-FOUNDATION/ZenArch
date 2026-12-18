// Task P5-058: acceptance of the agents-repo plugin on a real server with a fake `gh` program (a script run by node).
// What the cockpit shows matches the repo, no repo content is written to disk, the phone cannot reach it, a bare POST is refused.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ghProgram } from "../src/core/repair/share-gh.ts";
import { PairingCodes, pairPhone } from "../src/core/phones.ts";
import { PHONE_COOKIE, phoneHost, startPhoneListener } from "../src/server/phone-listener.ts";
import { phoneRoutes, serve } from "../src/server/serve.ts";
import type { Sitrep } from "../ui/src/lib/api.ts";
import { toRepos } from "../ui/src/lib/agents-repo.ts";
import { toAsks } from "../ui/src/lib/needs.ts";

const M = "ZEN-MARKER-7f3a";
const REG = `| Agent | Role | Status | Reaches | Card |\n|---|---|---|---|---|\n| Agent ${M} | lead | registered 2026-12-18 | GitHub | [card](agents/a.md) |\n`;
const CARD = `---\nname: a\ndisplay_name: Agent ${M}\nplatform: cli\nlast_seen: 2026-12-18\n---\n## Access\n| Resource | Read | Write | Status | Tested on |\n|---|---|---|---|---|\n| GitHub | yes | yes | verified | 2026-12-18 |\n`;
const KANBAN = `# Kanban — Mission ${M}\n\n## To claim\n\n### T-01 Claim ${M}\n- From: a  To: b\n- Updated: 2026-12-18\n\n## In progress\n\n### T-02 Work ${M}\n- Owner: a\n- Review: b, cycle 2/3\n- Updated: 2026-12-18\n\n## Done\n\n### T-03 Done ${M}\n- Result: ok\n`;
const FILES: Record<string, string> = { "REGISTRY.md": REG, "agents/a.md": CARD, "missions/m1/kanban.md": KANBAN };
const ISSUES = [{ number: 7, title: `Decide ${M}`, html_url: "https://github.com/own/agents/issues/7", created_at: "2026-12-18T10:00:00Z", user: { login: "bob" } }];

// The fake program answers like `gh api --method GET` after its own --jq: the endpoint is the last argument.
const SCRIPT = `const files = ${JSON.stringify(FILES)};
const issues = ${JSON.stringify(ISSUES)};
const e = process.argv[process.argv.length - 1];
if (e.includes("/git/trees/")) console.log(JSON.stringify({ sha: "s1", tree: Object.keys(files).map((path) => ({ path, size: 10 })) }));
else if (e.includes("/contents/")) process.stdout.write(files[e.split("/contents/")[1]] ?? "");
else if (e.includes("/issues?")) console.log(JSON.stringify(issues));
else process.exit(1);
`;

type Res = { status: number; text: string };
function call(port: number, method: string, url: string, headers: Record<string, string>, body?: string): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: url, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let text = "";
      res.on("data", (c) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}
function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    yield p;
    if (statSync(p).isDirectory()) yield* walk(p);
  }
}

test("the cockpit shows the repo as it is, writes none of it to disk, and keeps it off the phone", async () => {
  const base = mkdtempSync(path.join(tmpdir(), "zen-agacc-"));
  const home = path.join(base, "home");
  mkdirSync(path.join(home, "control"), { recursive: true });
  writeFileSync(path.join(home, "control", "agents-repos.json"), JSON.stringify({ repos: ["own/agents"] }));
  writeFileSync(path.join(base, "fake-gh.mjs"), SCRIPT);
  const gh = ghProgram([process.execPath, path.join(base, "fake-gh.mjs")], 30_000);
  const running = await serve({ home, port: 0, paperclip: false, projectsDir: path.join(base, "projects"), uiDir: path.join(base, "none"), agentsRepoGh: gh });
  const port = running.server.port;
  const token = { "x-zenarch-token": running.server.token };
  const write = { ...token, "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" };
  const codes = new PairingCodes();
  const phone = pairPhone(home, codes, { code: codes.create(home, { kind: "human" }).code, name: "p" });
  const listener = await startPhoneListener({ home, address: "192.168.1.20", port: 0, bind: "127.0.0.1", routes: phoneRoutes(home, path.join(base, "none")) });
  try {
    // A bare POST (no Origin, no JSON type) is refused before anything is read.
    const bare = await call(port, "POST", "/api/agents-repo/refresh", token, "{}");
    assert.ok(bare.status >= 400 && bare.status < 500, `refused, got ${bare.status}`);

    const refreshed = await call(port, "POST", "/api/agents-repo/refresh", write, "{}");
    assert.equal(refreshed.status, 200);
    const view = await call(port, "GET", "/api/agents-repo", token);
    assert.equal(view.status, 200);
    const body = JSON.parse(view.text) as { repos: { repo: string; state: string; agents: { key: string; fromCard?: { access: { resource: string; status: string }[] } }[]; missions: { mission?: string; tasks: { id: string; title: string; column: string; owner?: string; review?: { agent?: string; cycle?: number; of?: number } }[] }[]; needsBoard: { number: number; title: string; author: string }[] }[] };
    const [repo] = body.repos;
    assert.equal(body.repos.length, 1);
    assert.deepEqual([repo?.repo, repo?.state], ["own/agents", "ok"]);
    assert.deepEqual(repo?.agents.map((a) => [a.key, a.fromCard?.access[0]?.status]), [[`Agent ${M}`, "verified"]]);
    assert.deepEqual(repo?.missions.map((m) => [m.mission, m.tasks.map((t) => [t.id, t.title, t.column, t.owner, t.review?.agent, t.review?.cycle, t.review?.of])]), [
      [`Mission ${M}`, [["T-01", `Claim ${M}`, "claim", undefined, undefined, undefined, undefined], ["T-02", `Work ${M}`, "progress", "a", "b", 2, 3], ["T-03", `Done ${M}`, "done", undefined, undefined, undefined, undefined]]],
    ]);
    assert.deepEqual(repo?.needsBoard.map((i) => [i.number, i.title, i.author]), [[7, `Decide ${M}`, "bob"]]);

    // The UI side: one board-issue ask per Issue.
    const s = { from: "a", to: "b", sessions: [], autoRuns: [], contacts: [], quota: { recorded: false, why: "t" }, needsYou: [], agents: [] } as Sitrep;
    const asks = toAsks(s, toRepos(JSON.parse(view.text)));
    assert.deepEqual(asks.map((a) => [a.reason, a.who, a.where]), [["board-issue", `Decide ${M}`, "own/agents#7"]]);

    // The phone does not reach it, even signed in.
    const host = phoneHost("192.168.1.20", listener.port);
    const onPhone = await call(listener.port, "GET", "/api/agents-repo", { host, cookie: `${PHONE_COOKIE}=${phone.token}` });
    assert.notEqual(onPhone.status, 200);
    assert.ok(!onPhone.text.includes(M));
  } finally {
    await listener.close();
    await running.stop();
  }
  // After the reads and the stop, no file under the home holds anything of the repo.
  let files = 0;
  for (const p of walk(home)) {
    assert.ok(!p.includes(M), `${p} has the marker in its name`);
    if (statSync(p).isFile()) {
      files++;
      assert.ok(!readFileSync(p).includes(M), `${p} has repo content`);
    }
  }
  assert.ok(files > 0, "the walk saw files");
  rmSync(base, { recursive: true, force: true });
});
