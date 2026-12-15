// Task P6-069: the pure check of a bot profile, format v1.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkBotProfile } from "../src/core/bot-profile.ts";

const good = { profile: 1, id: "release-notes", name: " Release notes bot ", channel: "channel:telegram", owner: "human", capabilities: ["read", "send-message"], autonomy: "ask", ceiling: "L2" };

const problem = (value: unknown): string => {
  const r = checkBotProfile(value);
  assert.equal(r.ok, false);
  return r.ok ? "" : r.problem;
};

describe("bot profile format v1 (P6-069)", () => {
  it("accepts a good profile and trims its name", () => {
    const r = checkBotProfile(good);
    assert.ok(r.ok);
    assert.equal(r.ok && r.profile.name, "Release notes bot");
    assert.ok(checkBotProfile({ ...good, channel: "none", owner: "session:abc-123", capabilities: [], ceiling: "L0" }).ok);
    assert.ok(checkBotProfile({ ...good, channel: "hook:0b8f2c1e-4c55-4a5b-9a63-2f0a1c2d3e4f", owner: "agent:co/writer" }).ok);
  });

  it("refuses an unknown or newer format version", () => {
    assert.match(problem({ ...good, profile: 2 }), /version 2 is not known/);
    assert.match(problem({ ...good, profile: "1" }), /whole number/);
    assert.match(problem(null), /object/);
    assert.match(problem([good]), /object/);
  });

  it("refuses a missing, wrong or extra field, with the first problem in plain words", () => {
    const { name: _name, ...noName } = good;
    assert.match(problem(noName), /name/);
    assert.match(problem({ ...good, id: "Release Notes" }), /id is/);
    assert.match(problem({ ...good, channel: "https://example.com" }), /channel/);
    assert.match(problem({ ...good, owner: "someone" }), /owner/);
    assert.match(problem({ ...good, autonomy: "allow" }), /autonomy/);
    assert.match(problem({ ...good, token: "x" }), /unknown field "token"/);
  });

  it("allows only known capabilities, once each, and never a ceiling of L3 or L4", () => {
    assert.match(problem({ ...good, capabilities: ["read", "launch-rockets"] }), /unknown capability "launch-rockets"/);
    assert.match(problem({ ...good, capabilities: ["read", "read"] }), /twice/);
    assert.match(problem({ ...good, ceiling: "L3" }), /never a bot's ceiling/);
    assert.match(problem({ ...good, ceiling: "L4" }), /never a bot's ceiling/);
  });
});
