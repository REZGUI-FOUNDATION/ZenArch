import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyAction, classifyComputer, hasCardNumber, TOOLS } from "../src/sensors/computer-levels.mjs";

test("each verb of the table gets its level and kind", () => {
  const cases = [["read", "L0", "read"], ["navigate", "L1", "fetch-web"], ["click", "L2", "call-mcp-tool"], ["script", "L2", "call-mcp-tool"], ["submit", "L3", "send-message"], ["send", "L3", "send-message"], ["wiggle", "L2", "call-mcp-tool"]] as const;
  for (const [verb, level, kind] of cases) {
    const got = classifyAction({ verb, url: "https://example.org/a" });
    assert.deepEqual([got.level, got.kind], [level, kind], verb);
  }
});

test("a typed secret or card number is L4, and only a Luhn-valid number counts", () => {
  assert.equal(hasCardNumber("4111 1111 1111 1111"), true);
  assert.equal(hasCardNumber("4111 1111 1111 1112"), false);
  assert.equal(classifyAction({ verb: "type", text: "card 4111-1111-1111-1111" }).level, "L4");
  assert.equal(classifyAction({ verb: "type", text: "ghp_" + "a".repeat(36) }).level, "L4");
  assert.equal(classifyAction({ verb: "type", text: "hello there" }).level, "L2");
});

test("the human's hosts raise payments to L3 spend and account security to L4", () => {
  const hosts = { payments: ["pay.example.com"], security: ["account.example.net"] };
  assert.deepEqual(classifyAction({ verb: "click", url: "https://checkout.pay.example.com/x" }, hosts).kind, "spend");
  assert.equal(classifyAction({ verb: "click", url: "https://checkout.pay.example.com/x" }, hosts).level, "L3");
  assert.equal(classifyAction({ verb: "read", url: "https://pay.example.com/" }, hosts).level, "L0");
  assert.equal(classifyAction({ verb: "read", url: "https://account.example.net/2fa" }, hosts).level, "L4");
  assert.equal(classifyAction({ verb: "click", url: "https://notpay.example.com/" }, hosts).level, "L2");
});

test("only listed tools are classified; the default table is empty until each tool is checked", () => {
  assert.equal(Object.keys(TOOLS).length, 0);
  assert.equal(classifyComputer("some_browser_tool", { action: "click" }), undefined);
  const tools = { fake_browser: (input: unknown) => ({ verb: String((input as { action?: string }).action), url: "https://example.org" }) };
  assert.equal(classifyComputer("fake_browser", { action: "submit" }, {}, tools)?.level, "L3");
  assert.equal(classifyComputer("fake_browser", null, {}, tools)?.level, "L2");
});
