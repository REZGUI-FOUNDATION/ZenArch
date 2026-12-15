// Task P5-028: ACP permission requests become decision cards; never allow by default, never a lasting grant.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { askHuman, DEFAULT_WAIT_MS, outcomeFor } from "../src/adapters/acp/permission.ts";
import { LONGEST_WAIT_MS } from "../src/core/decisions-clean.ts";
import { listPending, writeAnswer } from "../src/core/decisions.ts";

const key = ["sk", "ant", "x".repeat(30)].join("-");
const params = { sessionId: "sess-1", toolCall: { toolCallId: "t1", title: "Run npm test", rawInput: { env: key } }, options: [
  { optionId: "always", name: "Always", kind: "allow_always" },
  { optionId: "once", name: "Allow", kind: "allow_once" },
  { optionId: "no", name: "Reject", kind: "reject_once" },
] };

describe("ACP permission requests (P5-028)", () => {
  it("maps answers: allow -> allow_once only; deny or none -> reject_once, else cancelled", () => {
    assert.deepEqual(outcomeFor(params, "allow"), { outcome: { outcome: "selected", optionId: "once" } });
    assert.deepEqual(outcomeFor(params, "deny"), { outcome: { outcome: "selected", optionId: "no" } });
    assert.deepEqual(outcomeFor(params, undefined), { outcome: { outcome: "selected", optionId: "no" } });
    const onlyAlways = { ...params, options: [{ optionId: "always", name: "A", kind: "allow_always" }] };
    assert.deepEqual(outcomeFor(onlyAlways, "allow"), { outcome: { outcome: "cancelled" } }, "never a lasting grant");
    assert.deepEqual(outcomeFor({}, "deny"), { outcome: { outcome: "cancelled" } });
  });

  it("writes a redacted card the cockpit lists, and waits for the human's answer", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-acp-perm-"));
    const asked = askHuman(home, params, { pollMs: 10 });
    await new Promise((r) => setTimeout(r, 30));
    const [card] = listPending(home);
    assert.equal(card?.tool_name, "Run npm test");
    assert.equal(card?.session_id, "sess-1");
    assert.equal(readFileSync(path.join(home, "decisions", "pending", `${card!.id}.json`), "utf8").includes(key), false, "secrets redacted");
    assert.equal(writeAnswer(home, card!.id, "allow", undefined), "ok");
    assert.deepEqual(await asked, { outcome: { outcome: "selected", optionId: "once" } });
  });

  it("an allow without the server's mac is a deny (P2-119, #331)", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-acp-perm-"));
    const asked = askHuman(home, params, { pollMs: 10 });
    await new Promise((r) => setTimeout(r, 30));
    const [card] = listPending(home);
    mkdirSync(path.join(home, "decisions", "answers"), { recursive: true });
    writeFileSync(path.join(home, "decisions", "answers", `${card!.id}.json`), '{"v":1,"behavior":"allow"}');
    assert.deepEqual(await asked, { outcome: { outcome: "selected", optionId: "no" } });
  });

  it("a card never outlives the decision cleaner's limit", () => assert.ok(DEFAULT_WAIT_MS <= LONGEST_WAIT_MS));

  it("no answer in time means reject", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-acp-perm-"));
    assert.deepEqual(await askHuman(home, params, { waitMs: 50, pollMs: 10 }), { outcome: { outcome: "selected", optionId: "no" } });
  });
});
