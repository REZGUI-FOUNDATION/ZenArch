import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEFAULT_CEILING, DESTINATIONS, destinationFor, gate, heldText, highest, type Destination, type Label } from "../src/core/sensitivity.ts";

const L = (level: Label["level"], reason = "test"): Label => ({ level, reason });
const d = (id: keyof typeof DESTINATIONS) => DESTINATIONS[id]!;

describe("sensitivity gate (P4-028)", () => {
  it("the highest part wins; nothing labelled counts as S1", () => {
    assert.deepEqual(highest([]), { level: "S1", reason: "unlabelled" });
    assert.deepEqual(highest([L("S0"), L("S2", "upload"), L("S1"), L("S2", "file")]), L("S2", "upload"));
  });

  it("S3 never goes to a model, even under a ceiling of S3", () => {
    const anyModel: Destination = { id: "x", kind: "model", ceiling: "S3" };
    for (const dest of [d("local-model"), anyModel]) assert.equal(gate(L("S3", "secret"), dest).action, "hold");
    assert.match(JSON.stringify(gate(L("S3", "secret"), d("local-model"))), /never goes to a model/);
  });

  it("the browser shows S3 masked and everything else as is", () => {
    assert.equal(gate(L("S3"), d("browser")).action, "mask");
    assert.equal(gate(L("S2"), d("browser")).action, "send");
  });

  it("holds data above a destination's ceiling and sends the rest", () => {
    const low: Destination = { id: "bot", kind: "other", ceiling: "S1" };
    assert.equal(gate(L("S2"), low).action, "hold");
    assert.equal(gate(L("S1"), low).action, "send");
    assert.equal(gate(L("S2"), d("local-model")).action, "send", "board Q3: the local gateway takes S2");
    assert.equal(gate(L("S3"), d("agent-session")).action, "hold");
  });

  it("default ceilings (board Q3, P4-031): S2 only to the local gateway and the user's own session", () => {
    for (const id of ["local-model", "agent-session", "mcp-tools"]) assert.equal(gate(L("S2"), destinationFor(id)).action, "send", id);
    assert.equal(DEFAULT_CEILING, "S1");
    for (const [id, kind] of [["telegram-bot", "other"], ["cloud-model", "model"], ["paired-tool", "agent-session"]] as const) {
      const dest = destinationFor(id, kind);
      assert.equal(dest.ceiling, "S1", id);
      assert.equal(gate(L("S2"), dest).action, "hold", id);
      assert.equal(gate(L("S1"), dest).action, "send", id);
    }
    assert.equal(destinationFor("toString").ceiling, "S1", "no prototype key counts as wired");
  });

  it("the placeholder never repeats the data", () => {
    assert.equal(heldText(L("S3", "sk-ant-secret")), "[held back: protected data]");
    assert.equal(heldText(L("S2")), "[held back: S2 data]");
  });
});
