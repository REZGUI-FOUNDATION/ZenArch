import assert from "node:assert/strict";
import { test } from "node:test";
import { byColumn, byScope, day, escalates, fileUrl, hasRepos, platformUrl, toRepos } from "../ui/src/lib/agents-repo.ts";
import type { Sitrep } from "../ui/src/lib/api.ts";
import { boardWait, toAsks, waitingCount } from "../ui/src/lib/needs.ts";

const body = { repos: [
  { repo: "own/agents", state: "ok", readAt: "2026-12-18T10:00:00.000Z", agents: [
    { key: "claude-code", fromRegistry: { agent: "Claude Code", role: "lead", status: "registered 2026-12-18", card: "agents/claude-code.md" },
      fromCard: { path: "agents/claude-code.md", displayName: "Claude Code", platform: "cli", lastSeen: "2026-12-18", access: [{ resource: "GitHub", status: "verified", testedOn: "2026-12-18" }, { resource: "Drive", status: "unverified" }, { resource: 3 }] } },
    { key: "muse", fromRegistry: { agent: "Muse", status: "waiting" } },
    { fromRegistry: {} },
  ] },
  { repo: "../evil", state: "ok", agents: [] },
  { repo: "own/lost", state: "weird", agents: [] },
] };

test("cloud agents: names, status, access and card path come from the registry and the card; bad repos and rows are dropped", () => {
  const [one, ...rest] = toRepos(body);
  assert.equal(rest.length, 0);
  assert.equal(one?.agents.length, 2);
  const [a, b] = one!.agents;
  assert.deepEqual([a?.name, a?.platform, a?.role, a?.registered, a?.card, a?.lastSeen], ["Claude Code", "cli", "lead", true, "agents/claude-code.md", "2026-12-18"]);
  assert.deepEqual(a?.access.map((x) => x.status), ["verified", "unverified"]);
  assert.deepEqual([b?.name, b?.registered, b?.access.length], ["Muse", false, 0]);
});

test("cloud agents: links are built here, a missing list shows nothing, a day is formatted", () => {
  assert.equal(fileUrl("own/agents", "agents/a b.md"), "https://github.com/own/agents/blob/HEAD/agents/a%20b.md");
  assert.equal(fileUrl("own/agents", "missions/m/kanban.md", 12), "https://github.com/own/agents/blob/HEAD/missions/m/kanban.md#L12");
  assert.deepEqual([hasRepos(undefined), hasRepos([]), hasRepos(toRepos(body))], [false, false, true]);
  assert.match(day("2026-12-18", "en"), /^(18 Dec|Dec 18),? 2026$/);
  assert.equal(day("soon", "en"), "soon");
  assert.deepEqual(toRepos("x"), []);
});

test("needs-board Issues become asks with a wait; an Issue link of another repo is dropped; the count follows", () => {
  const issue = (number: number, url: string) => ({ number, title: `T${number}`, url, createdAt: "2026-12-18T08:00:00.000Z", author: "bot" });
  const repos = toRepos({ repos: [{ repo: "own/agents", state: "ok", agents: [], needsBoard: [issue(7, "https://github.com/own/agents/issues/7"), issue(8, "https://evil.test/own/agents/issues/8")] }] });
  assert.equal(repos[0]?.needsBoard.length, 1);
  const s = { from: "a", to: "b", sessions: [], autoRuns: [], contacts: [], quota: { recorded: false, why: "t" }, needsYou: [], agents: [] } as Sitrep;
  const [ask, ...none] = toAsks(s, repos);
  assert.equal(none.length, 0);
  assert.deepEqual([ask?.key, ask?.reason, ask?.where, ask?.board?.author], ["b:own/agents#7", "board-issue", "own/agents#7", "bot"]);
  assert.equal(boardWait(ask!, Date.parse("2026-12-18T08:30:00.000Z")), 1_800_000);
  assert.deepEqual([waitingCount(s, [], repos), waitingCount(s, []), toAsks(s).length], [1, 0, 0], "without the repos nothing changes: the phone, the assistant and the alerts");
});

test("missions: tasks by column in file order, 3/3 escalates unless done, bad paths are dropped", () => {
  const task = (id: string, column: string, line: number, review?: object) => ({ id, title: id, column, line, ...(review === undefined ? {} : { review }) });
  const repos = toRepos({ repos: [{ repo: "own/agents", state: "ok", agents: [], missions: [
    { path: "missions/m1/kanban.md", mission: "Launch", tasks: [task("T-01", "claim", 5), task("T-02", "progress", 9, { cycle: 3, of: 3 }), task("T-03", "done", 14, { cycle: 3, of: 3 }), task("T-04", "progress", 20, { cycle: 1 }), task("T-05", "later", 30), task("T-06", "claim", 0)] },
    { path: "../x/kanban.md", tasks: [] },
  ] }] });
  const [m, ...rest] = repos[0]!.missions;
  assert.equal(rest.length, 0);
  assert.equal(m?.name, "Launch");
  const cols = byColumn(m!.tasks);
  assert.deepEqual([cols.claim, cols.progress, cols.done].map((c) => c.map((t) => t.id)), [["T-01"], ["T-02", "T-04"], ["T-03"]]);
  assert.deepEqual(m!.tasks.map(escalates), [false, true, false, false], "3/3 escalates; done does not; 1 of the default 3 does not");
  assert.equal(fileUrl("own/agents", m!.path, 9), "https://github.com/own/agents/blob/HEAD/missions/m1/kanban.md#L9");
});

test("agents repo names (P5-060): read the names, save the whole list, a refusal is not ok", async () => {
  const { readNames, saveNames, REPO_NAME } = await import("../ui/src/lib/agents-repo-names.ts");
  const sent: { url: string; body?: string }[] = [];
  const ok = (async (url: string, init?: RequestInit) => { sent.push({ url, ...(init?.body === undefined ? {} : { body: String(init.body) }) }); return new Response(JSON.stringify({ names: ["o/r"], repos: [] })); }) as unknown as typeof fetch;
  assert.deepEqual(await readNames(ok), ["o/r"]);
  assert.deepEqual(await saveNames(["o/r"], ok), { ok: true, names: ["o/r"] });
  assert.deepEqual(sent[1], { url: "/api/agents-repo/repos", body: '{"repos":["o/r"]}' });
  assert.equal((await saveNames(["x"], (async () => new Response("{}", { status: 400 })) as unknown as typeof fetch)).ok, false);
  assert.equal(await readNames((async () => { throw new Error("down"); }) as unknown as typeof fetch), undefined);
  assert.ok(REPO_NAME.test("a-b/c.d") && !REPO_NAME.test("a b/c") && !REPO_NAME.test("abc"));
});

test("cockpit: scope groups, health, domains and the Ready and Proposals lists come from the repo; bad rows are dropped", () => {
  const card = (scope: string | undefined, extra: object = {}) => ({ displayName: scope ?? "none", ...(scope === undefined ? {} : { scope }), ...extra });
  const issue = (n: number, url: string, extra: object = {}) => ({ number: n, title: `T${n}`, url, createdAt: "2026-12-18T08:00:00.000Z", author: "bot", ...extra });
  const [r] = toRepos({ repos: [{ repo: "own/agents", state: "ok",
    agents: [{ key: "a", health: "stalled", fromCard: card("Lab", { reportsTo: "lead", cost: "free", listens: true, interval: "every 60 min" }) }, { key: "b", health: "odd", fromCard: card("personal") }, { key: "c", fromCard: card(undefined) }, { key: "d", fromCard: card("moon") }],
    domains: [{ domain: "Docs", executors: "all", owner: "lead" }, { domain: "Code", executors: ["a", 3, "b"], scope: "lab" }, { executors: [] }],
    ready: [issue(1, "https://github.com/own/agents/issues/1", { labels: ["ready", 5], assignees: ["me"] }), issue(2, "https://evil.test/x")],
    proposals: [issue(3, "https://github.com/own/agents/issues/3")] }] });
  assert.deepEqual(byScope(r!.agents).map((g) => [g.scope, g.agents.map((a) => a.key)]), [["personal", ["b"]], ["lab", ["a"]], ["others", ["c", "d"]]]);
  const [a, b] = r!.agents;
  assert.deepEqual([a?.health, a?.reportsTo, a?.cost, a?.listens, a?.interval, b?.health], ["stalled", "lead", "free", true, "every 60 min", "unknown"]);
  assert.deepEqual(r!.domains.map((d) => [d.domain, d.executors, d.owner]), [["Docs", "all", "lead"], ["Code", ["a", "b"], undefined]]);
  assert.deepEqual(r!.ready.map((i) => [i.number, i.labels, i.assignees]), [[1, ["ready"], ["me"]]]);
  assert.deepEqual([r!.proposals.length, toRepos({ repos: [{ repo: "own/agents", state: "ok", agents: [] }] })[0]?.ready], [1, []]);
});

test("platform link: the first word that is a web host, built as https; a CLI, a version or a URL with a path gives none", () => {
  assert.equal(platformUrl("Muse (muse.ai)"), "https://muse.ai");
  assert.equal(platformUrl("web app at ChatGPT.com, paid"), "https://chatgpt.com");
  assert.equal(platformUrl("see foo.bar/x then baz.io."), "https://baz.io");
  assert.deepEqual(["Codex CLI (Node.js)", "reads AGENTS.md"].map(platformUrl), [undefined, undefined]);
  assert.equal(toRepos({ repos: [{ repo: "own/agents", state: "ok", agents: [], needsBoard: [{ number: 3, title: "T", url: "https://github.com/Own/Agents/issues/3", createdAt: "2026-12-18T08:00:00.000Z", author: "bot" }] }] })[0]?.needsBoard.length, 1, "GitHub's letter case");
  assert.deepEqual(["Claude Code CLI", "v1.2 build", "https://evil.test/x", "a@b.com", "", undefined].map(platformUrl), [undefined, undefined, undefined, undefined, undefined, undefined]);
});

test("the Telegram alerts switch: the state is read and saved, a bad answer shows nothing (P5-075)", async () => {
  const { toAlerts, readAlerts, saveAlerts } = await import("../ui/src/lib/agents-repo-names.ts");
  assert.deepEqual(toAlerts({ on: true, state: "waiting", paired: 1, ready: 0 }), { on: true, state: "waiting" });
  assert.equal(toAlerts({ on: "yes", state: "ready" }), undefined);
  assert.equal(toAlerts({ on: true, state: "chat-id-123" }), undefined);
  const ok = (body: unknown) => (async () => ({ ok: true, json: async () => body })) as unknown as typeof fetch;
  assert.deepEqual(await readAlerts(ok({ alerts: { on: false, state: "off" } })), { on: false, state: "off" });
  let sent: { url: string; body: string } | undefined;
  const spy = (async (url: string, init: { body: string }) => { sent = { url, body: init.body }; return { ok: true, json: async () => ({ alerts: { on: true, state: "no-chat" } }) }; }) as unknown as typeof fetch;
  assert.deepEqual(await saveAlerts(true, spy), { on: true, state: "no-chat" });
  assert.deepEqual(sent, { url: "/api/agents-repo/alerts", body: '{"on":true}' });
  assert.equal(await saveAlerts(true, (async () => { throw new Error("down"); }) as unknown as typeof fetch), undefined);
});
