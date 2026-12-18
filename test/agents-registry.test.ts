import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_ROWS, agentCards, parseAgentCard, parseRegistry } from "../src/core/agents-registry.ts";
const REGISTRY = `# Registry
| Agent | Role | Status | Reaches | Card |
|---|---|---|---|---|
| Claude Code | lead; technical | registered 2026-12-18 | GitHub, local PC | [card](agents/claude-code.md) |
| Muse | reviewer | [TO VERIFY] |  | [card](agents/muse.md) |
| broken row
| Codex | | | | |
`;
const CARD = `---
name: claude-code
display_name: Claude Code
platform: local
projects: [zenarch, "lab"]
registered: 2026-12-18
last_seen: 2026-13-45
---
## Access
| Resource | Read | Write | Status | Tested on |
|---|---|---|---|---|
| GitHub agents-core | yes | yes | verified | 2026-12-18 |
| Google Drive | | | unverified | |
| Slack | yes | no | maybe | soon |
`;
describe("parseRegistry (P5-052)", () => {
  it("reads rows, keeps [TO VERIFY], skips malformed rows", () => {
    const rows = parseRegistry(REGISTRY + "|  | no name | x | y | |\n");
    assert.deepEqual(rows.map((r) => r.agent), ["Claude Code", "Muse", "Codex"]);
    assert.equal(rows[0]!.card, "agents/claude-code.md");
    assert.equal(rows[1]!.status, "[TO VERIFY]");
  });
  it("tolerates missing columns, other case, no table, and big input", () => {
    assert.deepEqual(parseRegistry("| AGENT | role |\n|--|--|\n| A | r |"), [{ agent: "A", role: "r", status: undefined, reaches: undefined }]);
    assert.deepEqual(parseRegistry("no table"), []);
    assert.deepEqual(parseRegistry("| Agent |\n|-|\n| A |\n" + "x".repeat(300 * 1024)), []);
    const many = "| Agent |\n|-|\n" + Array.from({ length: 500 }, (_, i) => `| a${i} |`).join("\n");
    assert.equal(parseRegistry(many).length, MAX_ROWS);
  });
});
describe("parseAgentCard (P5-052)", () => {
  it("reads frontmatter, lists, access and notes a bad date", () => {
    const c = parseAgentCard(CARD, "agents/claude-code.md");
    assert.equal(c.displayName, "Claude Code");
    assert.deepEqual(c.projects, ["zenarch", "lab"]);
    assert.deepEqual([c.registered, c.lastSeen], ["2026-12-18", undefined]);
    assert.ok(c.notes.some((n) => n.includes("last_seen")));
    assert.deepEqual(c.access.map((a) => a.status), ["verified", "unverified", "unknown"]);
    assert.deepEqual(c.access[0], { resource: "GitHub agents-core", read: "yes", write: "yes", status: "verified", testedOn: "2026-12-18" });
    assert.ok(c.notes.some((n) => n.includes("Slack")));
  });
  it("gives a note, not an error, for broken frontmatter", () => {
    const c = parseAgentCard("---\nname: x\n# no end\n", "agents/x.md");
    assert.ok(c.notes.includes("frontmatter not closed"));
  });
});
describe("agentCards (P5-052)", () => {
  it("joins by link, then by name, adds orphans, skips the template", () => {
    const list = agentCards(REGISTRY, [
      { path: "agents/claude-code.md", text: CARD },
      { path: "agents/codex.md", text: "---\nname: codex\n---\n" },
      { path: "agents/_TEMPLATE.md", text: "---\nname: t\n---\n" },
      { path: "agents/orphan.md", text: "---\ndisplay_name: Orphan\n---\n" },
    ]);
    assert.deepEqual(list.map((e) => e.key), ["Claude Code", "Muse", "Codex", "Orphan"]);
    assert.equal(list[0]!.fromCard?.name, "claude-code");
    assert.equal(list[2]!.fromCard?.name, "codex");
  });
});
describe("new registry columns and card fields (P5-063)", () => {
  const REG2 = `| Agent | Scope | Role | Status | Reaches | Reports to | Card |
|---|---|---|---|---|---|---|
| Nova | personal | helper | active | GitHub | Atlas | [card](agents/nova-personal.md) |
| Atlas | lab | lead | active | | | agents/atlas-lab.md |
`;
  it("keeps scope and reports to", () => {
    const rows = parseRegistry(REG2);
    assert.equal(rows[0]!.scope, "personal");
    assert.equal(rows[0]!.reportsTo, "Atlas");
    assert.equal(rows[1]!.reportsTo, undefined);
    assert.equal(rows[1]!.card, "agents/atlas-lab.md");
  });
  it("reads account, model, scope, reports_to, cost, listens, interval and a block list", () => {
    const c = parseAgentCard(`---
name: nova
account: nova@example.test
model: model-x
scope: personal
reports_to: Atlas
cost: Subscription
listens: Yes
interval: every 90 min
standing_permissions:
  - read repo
  - "comment on issues"
---
`, "agents/nova-personal.md");
    assert.deepEqual([c.account, c.model, c.scope, c.reportsTo, c.cost, c.listens], ["nova@example.test", "model-x", "personal", "Atlas", "subscription", true]);
    assert.equal(c.interval, "every 90 min");
    assert.equal(c.intervalMinutes, 90);
    assert.deepEqual(c.standingPermissions, ["read repo", "comment on issues"]);
    assert.deepEqual(c.notes, []);
  });
  it("accepts an inline list, hours, and keeps odd values as unknown", () => {
    const c = parseAgentCard("---\ncost: pay as you go\nlistens: sometimes\ninterval: every 2 hours\nstanding_permissions: [a, b]\n---\n", "agents/x.md");
    assert.equal(c.cost, "unknown");
    assert.equal(c.costRaw, "pay as you go");
    assert.equal(c.listens, undefined);
    assert.equal(c.intervalMinutes, 120);
    assert.deepEqual(c.standingPermissions, ["a", "b"]);
  });
  it("reads the intervals the shared repo cards really use", () => {
    const minutes = (iv: string) => parseAgentCard(`---\ninterval: ${iv}\n---\n`, "agents/z.md").intervalMinutes;
    assert.deepEqual(["1h", "every 60 minutes, 08:00-22:00 Africa/Algiers", "every 30 mins", "every 15m", "daily at 09:00 and 18:00 (Algiers)", "hourly", "every 1 month"].map(minutes), [60, 60, 30, 15, 1440, 60, undefined]);
  });
  it("matches registry columns by name: Scope second, as in the shared repo, parses every field", () => {
    const [row] = parseRegistry(REG2);
    assert.deepEqual([row!.agent, row!.scope, row!.role, row!.status, row!.reaches, row!.reportsTo, row!.card], ["Nova", "personal", "helper", "active", "GitHub", "Atlas", "agents/nova-personal.md"]);
  });
  it("keeps a free-text interval raw without minutes, and old cards stay unchanged", () => {
    const c = parseAgentCard("---\ninterval: when asked\nlistens: no\n---\n", "agents/y.md");
    assert.equal(c.interval, "when asked");
    assert.equal(c.intervalMinutes, undefined);
    assert.equal(c.listens, false);
    assert.equal(parseAgentCard(CARD, "agents/c.md").cost, undefined);
  });
});
