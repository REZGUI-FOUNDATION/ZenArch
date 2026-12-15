import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { classify } from "../src/sensors/risk.mjs";
import { classifyShell } from "../src/sensors/shell-risk.mjs";

interface Case { tool: string; input: object; level: string; kind: string }
const { cases } = JSON.parse(readFileSync(new URL("./fixtures/policy/classify.json", import.meta.url), "utf8")) as { cases: Case[] };

describe("classification fixtures of common tools (P2-022)", () => {
  it("covers shell, edit, write, web fetch and MCP tools", () => {
    for (const tool of ["Bash", "PowerShell", "Edit", "Write", "WebFetch"]) assert.ok(cases.some((c) => c.tool === tool), tool);
    assert.ok(cases.some((c) => c.tool.startsWith("mcp__")));
  });

  for (const c of cases) {
    const label = `${c.tool} ${JSON.stringify(c.input).slice(0, 70)}`;
    it(label, () => {
      const got = classify({ tool: c.tool, input: c.input, cwd: "/w/site", home: "/u" }, { shell: classifyShell });
      assert.deepEqual({ level: got.level, kind: got.kind }, { level: c.level, kind: c.kind });
    });
  }
});
