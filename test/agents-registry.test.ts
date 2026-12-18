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
