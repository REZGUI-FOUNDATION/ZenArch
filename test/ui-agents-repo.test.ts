import assert from "node:assert/strict";
import { test } from "node:test";
import { day, fileUrl, hasRepos, toRepos } from "../ui/src/lib/agents-repo.ts";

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
