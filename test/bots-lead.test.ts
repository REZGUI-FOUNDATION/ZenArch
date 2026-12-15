// Task P6-025: the bots lead mark, human source only, audited, only for an agent that may lead.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { botsLead, setBotsLead } from "../src/core/bots-lead.ts";
import { setLeadMark } from "../src/core/leads.ts";

const human = { kind: "human" as const };
const t = (s: number): Date => new Date(Date.UTC(2026, 11, 15, 12, 0, s));
const home = (): string => mkdtempSync(path.join(tmpdir(), "zen-botslead-"));
const audit = (h: string): string => readdirSync(path.join(h, "audit")).map((f) => readFileSync(path.join(h, "audit", f), "utf8")).join("");
const count = (h: string, action: string): number => audit(h).split(`"${action}"`).length - 1;

describe("bots lead mark (P6-025)", () => {
  it("marks one agent that may lead, replaces it, clears it, each audited", () => {
    const h = home();
    setLeadMark(h, human, "session:aaa", true, t(0));
    setLeadMark(h, human, "agent:co/writer", true, t(1));
    assert.equal(botsLead(h), undefined, "none by default");
    assert.deepEqual(setBotsLead(h, human, "session:aaa", t(2)), { lead: "session:aaa", marked: t(2).toISOString() });
    assert.equal(botsLead(h)?.lead, "session:aaa");
    setBotsLead(h, human, "agent:co/writer", t(3));
    assert.equal(botsLead(h)?.lead, "agent:co/writer", "at most one: the new mark replaces the old");
    assert.equal(setBotsLead(h, human, undefined, t(4)), undefined);
    assert.equal(botsLead(h), undefined);
    assert.equal(setBotsLead(h, human, undefined, t(5)), undefined, "clearing twice is a no-op");
    assert.equal(count(h, "bots-lead.set"), 2);
    assert.equal(count(h, "bots-lead.clear"), 1);
    assert.equal(new AuditLog(h).verify().ok, true);
  });

  it("refuses an agent without a may-lead mark, and ends the role when that mark is cleared", () => {
    const h = home();
    assert.throws(() => setBotsLead(h, human, "session:bbb", t(0)), /may-lead/);
    setLeadMark(h, human, "session:bbb", true, t(1));
    setBotsLead(h, human, "session:bbb", t(2));
    setLeadMark(h, human, "session:bbb", false, t(3));
    assert.equal(botsLead(h), undefined, "no may-lead mark, no bots lead");
    assert.equal(count(h, "bots-lead.refused"), 1);
  });

  it("refuses any source but the human, audited", () => {
    const h = home();
    setLeadMark(h, human, "session:ccc", true, t(0));
    for (const kind of ["agent", "automation", "device"] as const) assert.throws(() => setBotsLead(h, { kind, id: "session:ccc" }, "session:ccc", t(1)), /only the human/);
    assert.throws(() => setBotsLead(h, { kind: "agent" }, undefined, t(2)), /only the human/);
    assert.equal(botsLead(h), undefined);
    assert.equal(count(h, "bots-lead.refused"), 4);
  });
});
