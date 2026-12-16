import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ACTION_KINDS } from "../src/core/autonomy.ts";
import { classify, higher, isInside, normPath } from "../src/sensors/risk.mjs";

const at = (tool: string, input: object = {}) => classify({ tool, input, cwd: "/w/site", home: "/u" });

describe("risk levels (P2-021)", () => {
  it("reads are L0, edits in the project L1", () => {
    assert.deepEqual(at("Read", { file_path: "/w/site/a.ts" }), { level: "L0", kind: "read", why: "reads only" });
    assert.equal(at("Grep", { pattern: "x" }).level, "L0");
    assert.deepEqual(at("Edit", { file_path: "src/a.ts" }), { level: "L1", kind: "edit-project-files", why: "edits a file in the project" });
    assert.equal(at("NotebookEdit", { notebook_path: "/w/site/n.ipynb" }).level, "L1");
  });

  it("an edit outside the project or with no path is L2", () => {
    assert.equal(at("Write", { file_path: "/w/other/a.ts" }).level, "L2");
    assert.equal(at("Write", { file_path: "../site2/a.ts" }).level, "L2", "a sibling folder is outside");
    assert.equal(at("Write", {}).level, "L2");
  });

  it("changing an agent tool's settings is L3 change-security-settings", () => {
    for (const file of ["/w/site/.claude/settings.json", "~/.claude/settings.json", ".claude/settings.local.json", "C:\\Users\\u\\.claude\\settings.json"]) {
      assert.deepEqual(at("Edit", { file_path: file }).kind, "change-security-settings", file);
    }
  });

  it("web, MCP, shell and unknown tools are L2", () => {
    assert.equal(at("WebFetch", { url: "https://example.com" }).kind, "fetch-web");
    assert.equal(at("mcp__github__create_issue").kind, "call-mcp-tool");
    for (const tool of ["mcp__stripe__create_payment_intent", "mcp__stripe__stripe_update_subscription", "mcp__shop__buyNow", "mcp__bank__transfer_funds", "mcp__broker__place_order", "mcp__shop__create_checkout_session", "mcp__claude_ai_PayPal__create_invoice"])
      assert.deepEqual([at(tool).level, at(tool).kind], ["L3", "spend"], tool);
    for (const tool of ["mcp__stripe__list_charges", "mcp__stripe__stripe_get_balance", "mcp__git__git_checkout", "mcp__files__transfer_file", "mcp__shop__search_orders", "mcp__db__order_rows", "mcp__notes__create_note"])
      assert.equal(at(tool).kind, "call-mcp-tool", tool);
    assert.deepEqual(at("Bash", { command: "ls" }), { level: "L2", kind: "run-shell", why: "a shell command" });
    assert.equal(at("SomethingNew").level, "L2");
    assert.equal(classify({ tool: 42, input: null }).level, "L2", "bad input is never lower than L2");
  });

  it("tools the human marks as spending are L3 spend; the shell classifier is used when given", () => {
    assert.equal(classify({ tool: "mcp__shop__buy" }, { spend: ["mcp__shop__buy"] }).kind, "spend");
    const shell = () => ({ level: "L0" as const, kind: "read" as const, why: "stub" });
    assert.equal(classify({ tool: "PowerShell", input: { command: "Get-Location" } }, { shell }).level, "L0");
  });

  it("every kind it returns is a known action kind", () => {
    for (const tool of ["Read", "Edit", "WebSearch", "mcp__a__b", "Bash", "X"]) assert.ok(ACTION_KINDS.includes(at(tool, { file_path: "a" }).kind));
  });

  it("paths: ~, $HOME and %USERPROFILE% expand; Windows drives compare without case", () => {
    assert.equal(normPath("~/.claude/x", "/w", "/u"), "/u/.claude/x");
    assert.equal(normPath("%USERPROFILE%\\a\\..\\b", "/w", "C:\\Users\\u"), "c:/Users/u/b");
    assert.equal(normPath("$HOME", "/w", "/u"), "/u");
    assert.ok(isInside("c:/users/u/b", "C:/Users/u"));
    assert.ok(!isInside("/w/site2", "/w/site"));
    assert.ok(isInside("/anything", "/"));
    assert.equal(higher("L1", "L3"), "L3");
  });
});
