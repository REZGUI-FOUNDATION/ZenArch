// Kit case: the OpenClaw adapter. Runs the real normalizer on the recorded sessions.list reply and on the hand-built states.
import { AGENTS_RECORD, foldAgents } from "../../src/core/agents.ts";
import type { AgentRow, AgentSnapshot } from "../../src/core/agents.ts";
import type { JournalRecord } from "../../src/core/journal.ts";
import { toSnapshot } from "../../src/adapters/openclaw/normalize.ts";
import { check, fixture, leaks, must, noFixture, PROBE } from "./common.ts";
import type { AdapterCase } from "./common.ts";

interface Recorded { "sessions.list": { sessions: Record<string, unknown>[] } }
interface States { sessions: unknown[]; expect: Record<string, Partial<AgentRow>> }

const gw = { id: "kit" };
const record = (data: AgentSnapshot, ts: string): JournalRecord => ({ v: 1, id: `k-${ts}`, ts, type: AGENTS_RECORD, source: "openclaw", data }) as JournalRecord;

export const openclaw: AdapterCase = {
  id: "openclaw",
  async run() {
    const rec = await fixture<Recorded>("fixtures/openclaw/sessions-2026-12-15.json");
    const states = await fixture<States>("fixtures/adapter-kit/openclaw-states.json");
    const payload = rec["sessions.list"];
    const snap = (sessions: unknown[] = payload.sessions) => toSnapshot(gw, { sessions });
    return [
      await check("sessions", () => { const s = snap(); must(s.agents.length > 0, "no session found"); return `${s.agents.length} session in the recorded reply`; }),
      await check("events", () => {
        const [c] = foldAgents([record(snap(), "2026-01-01T00:00:00.000Z")]);
        must(c !== undefined && c.agents.length === snap().agents.length, "the snapshot did not fold into the agent list");
        return "the snapshot folds into the gateway row";
      }),
      await check("cut", () => {
        const s = snap([...payload.sessions, { key: "" }, { displayName: "no key" }, "{\"key\":\"x\",\"disp", null]);
        must(s.agents.length === payload.sessions.length, "a cut row got through");
        must(toSnapshot(gw, { sessions: "cut" }).agents.length === 0 && toSnapshot(gw, undefined).agents.length === 0, "a cut payload was not refused");
        return "whole rows kept, cut rows and a cut payload give nothing";
      }),
      await check("repeat", () => {
        const a = snap(states.sessions);
        const newer = record(a, "2026-01-01T00:00:10.000Z");
        const older = record({ ...a, agents: [] }, "2026-01-01T00:00:05.000Z");
        const once = JSON.stringify(foldAgents([newer]));
        must(JSON.stringify(foldAgents([newer, newer])) === once, "a repeated snapshot changed the result");
        must(JSON.stringify(foldAgents([newer, older])) === once, "an older snapshot arriving late replaced the newer one");
        const rev = snap([...states.sessions].reverse());
        const id = (x: AgentRow) => `${x.agent}:${x.state}:${x.ended}`;
        must(JSON.stringify(rev.agents.map(id).sort()) === JSON.stringify(a.agents.map(id).sort()), "the order of the rows changed what they say");
        return "repeated and late snapshots change nothing; row order does not matter";
      }),
      await check("states", () => {
        const s = snap(states.sessions);
        for (const [id, want] of Object.entries(states.expect)) {
          const row = s.agents.find((x) => x.agent === id);
          must(row !== undefined, `${id}: no row`);
          for (const [k, v] of Object.entries(want)) must(JSON.stringify((row as unknown as Record<string, unknown>)[k]) === JSON.stringify(v), `${id}: ${k} is not ${JSON.stringify(v)}`);
        }
        return `${Object.keys(states.expect).length} session states map as documented`;
      }),
      await check("secret", () => {
        const bad = payload.sessions.map((x) => ({ ...x, displayName: `n ${PROBE}`, label: PROBE, agentId: PROBE }));
        must(!leaks(snap(bad)), "a token in a session field reaches the snapshot that is journaled");
        return "no secret reaches the snapshot";
      }),
      noFixture("decision", "approvals are not read yet (permissionModePending is not mapped) and no recording of one exists"),
    ];
  },
};
