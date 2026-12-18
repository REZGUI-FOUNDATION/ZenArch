// Kit case: the agent company adapter (Paperclip). Runs the real normalizer on the recorded reply and on the hand-built states.
import { AGENTS_RECORD, foldAgents } from "../../src/core/agents.ts";
import type { AgentRow, AgentSnapshot } from "../../src/core/agents.ts";
import type { JournalRecord } from "../../src/core/journal.ts";
import { toSnapshot } from "../../src/adapters/paperclip/normalize.ts";
import { check, fixture, leaks, must, PROBE } from "./common.ts";
import type { AdapterCase } from "./common.ts";

interface Recorded { company: { id: string; name?: string }; agents: unknown[]; issues: unknown[]; runs: unknown[]; approvals: unknown[] }
interface States { agents: { id: string }[]; expect: Record<string, Partial<AgentRow>>; approvals: unknown[]; pendingApprovals: number }

const record = (data: AgentSnapshot, ts: string): JournalRecord => ({ v: 1, id: `k-${ts}`, ts, type: AGENTS_RECORD, source: "paperclip", data }) as JournalRecord;
const key = (a: AgentRow): string => `${a.agent}:${a.state}:${a.paused}:${a.ended}`;

export const paperclip: AdapterCase = {
  id: "paperclip",
  async run() {
    const rec = await fixture<Recorded>("fixtures/paperclip/zen-2026-12-13.json");
    const states = await fixture<States>("fixtures/adapter-kit/paperclip-states.json");
    const snap = (agents: unknown[] = rec.agents) => toSnapshot(rec.company, agents, rec.issues, rec.runs, rec.approvals);
    return [
      await check("sessions", () => { const s = snap(); must(s.agents.length > 0, "no agent found"); return `${s.agents.length} agents in the recorded company`; }),
      await check("events", () => {
        const [c] = foldAgents([record(snap(), "2026-01-01T00:00:00.000Z")]);
        must(c !== undefined && c.agents.length === snap().agents.length, "the snapshot did not fold into the agent list");
        return "the snapshot folds into the company row";
      }),
      await check("cut", () => {
        const half = rec.agents.slice(0, Math.ceil(rec.agents.length / 2));
        const cut = [...half, { id: "cut-row" }, "{\"id\":\"x\",\"na", null];
        const s = snap(cut);
        must(s.agents.length === half.length && s.agents.every((a) => a.agent !== "" && a.name !== ""), "a cut row got through");
        return `${half.length} whole rows kept, the cut ones dropped`;
      }),
      await check("repeat", () => {
        const a = snap();
        const newer = record(a, "2026-01-01T00:00:10.000Z");
        const older = record({ ...a, agents: [] }, "2026-01-01T00:00:05.000Z");
        const once = JSON.stringify(foldAgents([newer]));
        must(JSON.stringify(foldAgents([newer, newer])) === once, "a repeated snapshot changed the result");
        must(JSON.stringify(foldAgents([newer, older])) === once, "an older snapshot arriving late replaced the newer one");
        const reversed = snap([...rec.agents].reverse());
        must(JSON.stringify(reversed.agents.map(key).sort()) === JSON.stringify(a.agents.map(key).sort()), "the order of the rows changed what they say");
        return "repeated and late snapshots change nothing; row order does not matter";
      }),
      await check("states", () => {
        const s = toSnapshot({ id: "k" }, states.agents, [], [], states.approvals);
        for (const [id, want] of Object.entries(states.expect)) {
          const row = s.agents.find((a) => a.agent === id);
          must(row !== undefined, `${id}: no row`);
          for (const [k, v] of Object.entries(want)) must(JSON.stringify((row as unknown as Record<string, unknown>)[k]) === JSON.stringify(v), `${id}: ${k} is not ${JSON.stringify(v)}`);
        }
        must(s.pendingApprovals === states.pendingApprovals, "the pending approvals are not counted");
        return `${Object.keys(states.expect).length} status words map as documented`;
      }),
      await check("secret", () => {
        const bad = rec.agents.map((a) => ({ ...(a as object), name: `n ${PROBE}`, role: PROBE, title: PROBE, status: "error", errorReason: `failed with ${PROBE}`, adapterConfig: { token: PROBE } }));
        must(!leaks(snap(bad)), "a token in an agent field reaches the snapshot that is journaled");
        return "no secret reaches the snapshot";
      }),
      await check("decision", () => {
        const s = toSnapshot({ id: "k" }, states.agents, [], [], states.approvals);
        const row = s.agents.find((a) => a.agent === "p-wait");
        must(row?.needsYou?.reason === "approval" && row.state === "idle", "a pending approval is not kept as a decision");
        return "a pending approval stays a need for the human, and the state stays idle";
      }),
    ];
  },
};
