import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { health } from "../src/core/agents-health.ts";
import { parseAgentCard } from "../src/core/agents-registry.ts";

const card = (fm: string) => parseAgentCard(`---\n${fm}\n---\n`, "agents/nova-personal.md");
const today = new Date("2026-12-18T15:30:00Z");

describe("health (P5-065)", () => {
  it("ok inside interval plus one day, stalled after", () => {
    // every 60 min + 1 day: seen 2026-12-17 is 1 day old (ok), 2026-12-16 is 2 days old (stalled)
    assert.equal(health(card("interval: every 60 min\nlistens: yes\nlast_seen: 2026-12-17"), today), "ok");
    assert.equal(health(card("interval: every 60 min\nlistens: yes\nlast_seen: 2026-12-18"), today), "ok");
    assert.equal(health(card("interval: every 60 min\nlistens: yes\nlast_seen: 2026-12-16"), today), "stalled");
  });
  it("a long interval widens the window (every 48 hours: stalled after 3 days)", () => {
    assert.equal(health(card("interval: every 48 hours\nlast_seen: 2026-12-15"), today), "ok");
    assert.equal(health(card("interval: every 48 hours\nlast_seen: 2026-12-14"), today), "stalled");
  });
  it("manual: listens no, no interval, or an interval that does not parse; manual wins over unknown", () => {
    assert.equal(health(card("listens: no\ninterval: every 5 min\nlast_seen: 2026-01-01"), today), "manual");
    assert.equal(health(card("last_seen: 2026-01-01"), today), "manual");
    assert.equal(health(card("interval: when asked\nlast_seen: 2026-01-01"), today), "manual");
    assert.equal(health(card("listens: no"), today), "manual");
  });
  it("unknown without last_seen (or with a bad date); a future date is ok", () => {
    assert.equal(health(card("interval: every 30 min\nlistens: yes"), today), "unknown");
    assert.equal(health(card("interval: every 30 min\nlast_seen: 2026-13-45"), today), "unknown");
    assert.equal(health(card("interval: every 30 min\nlast_seen: 2027-01-01"), today), "ok");
  });
  it("only the date of the clock counts, not the hour", () => {
    const f = card("interval: every 60 min\nlast_seen: 2026-12-17");
    assert.equal(health(f, new Date("2026-12-18T00:00:00Z")), "ok");
    assert.equal(health(f, new Date("2026-12-18T23:59:59Z")), "ok");
    assert.equal(health(f, new Date("2026-12-19T00:00:00Z")), "stalled");
  });
});
