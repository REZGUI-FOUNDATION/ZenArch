// Demo data: fake sessions and a fake agent company, so every screen state can be seen with no real agents.
// Pure: no clock, no file access; the caller passes `now`. Every id, name and path looks fake on sight.
// The records have the shape the real adapters journal (hook.<event> from "claude-code",
// "orchestrator.agents" from an orchestrator), so the normal folds and the UI treat them like real data.
import type { AgentRow, AgentSnapshot } from "../core/agents.ts";

export interface DemoRecord {
  type: string;
  source: string;
  data: unknown;
  at: Date;
}

const MIN = 60_000;
const SESSIONS = ["demo-s1", "demo-s2", "demo-s3", "demo-s4", "demo-s5"] as const;
const CWD: Record<string, string> = {
  "demo-s1": "/demo/shop-site",
  "demo-s2": "/demo/blog",
  "demo-s3": "/demo/api",
  "demo-s4": "/demo/blog",
  "demo-s5": "/demo/api",
};
// Board 15/12/2026: more quiet sessions in a few folders and a second, larger company, so the map shows its
// sunflowers (sessions around each folder, folders around the tool) and a container that starts closed.
const QUIET = ["/demo/api", "/demo/api", "/demo/blog", "/demo/docs", "/demo/docs", "/demo/docs", "/demo/shop-site", "/demo/blog"];
QUIET.forEach((cwd, i) => { CWD[`demo-q${i + 1}`] = cwd; });

function hook(session: string, event: string, at: Date, extra: Record<string, unknown> = {}): DemoRecord {
  return {
    type: `hook.${event}`,
    source: "claude-code",
    at,
    data: { session_id: session, cwd: CWD[session], model: "demo-model", hook_event_name: event, ...extra },
  };
}

function ago(now: Date, minutes: number): Date {
  return new Date(now.getTime() - minutes * MIN);
}

function agent(id: string, name: string, role: string, fields: Partial<AgentRow>): AgentRow {
  return { agent: id, name, role, state: "idle", paused: false, ended: false, nativeStatus: "idle", openIssues: 0, liveRuns: 0, ...fields };
}

function demoAgents(): AgentSnapshot {
  return {
    company: "demo-co",
    companyName: "Demo Company",
    pendingApprovals: 1,
    agents: [
      agent("demo-a1", "Demo Boss", "ceo", { title: "Chief of Demos", state: "working", nativeStatus: "running", openIssues: 3, liveRuns: 1 }),
      agent("demo-a2", "Demo Builder", "engineer", { reportsTo: "demo-a1", state: "working", nativeStatus: "running", openIssues: 2, liveRuns: 1 }),
      agent("demo-a3", "Demo Writer", "writer", { reportsTo: "demo-a1", state: "idle", nativeStatus: "idle", openIssues: 1 }),
      agent("demo-a4", "Demo Tester", "qa", { reportsTo: "demo-a2", state: "stuck", stuckReason: "error", error: "demo error: test run failed", nativeStatus: "error", openIssues: 1 }),
      agent("demo-a5", "Demo Designer", "designer", { reportsTo: "demo-a1", state: "idle", paused: true, nativeStatus: "paused" }),
    ],
  };
}

function demoStudio(): AgentSnapshot {
  const crew = ["Lead", "Planner", "Coder", "Reviewer", "Painter", "Editor", "Mixer", "Archivist", "Scout", "Helper"];
  return {
    company: "demo-studio",
    companyName: "Demo Studio",
    pendingApprovals: 0,
    agents: crew.map((role, i) => agent(`demo-b${i + 1}`, `Studio ${role}`, role.toLowerCase(), i === 0 ? { state: "working", nativeStatus: "running" } : { reportsTo: i < 4 ? "demo-b1" : `demo-b${2 + (i % 3)}` })),
  };
}

/** Records for the last ~2 hours, oldest first: working, needs you (permission), stuck (3 failures), idle, ended. */
export function demoSeed(now: Date): DemoRecord[] {
  const records: DemoRecord[] = [
    // demo-s5: ended
    hook("demo-s5", "session-start", ago(now, 118)),
    hook("demo-s5", "user-prompt-submit", ago(now, 117)),
    hook("demo-s5", "pre-tool-use", ago(now, 116), { tool_name: "Read" }),
    hook("demo-s5", "post-tool-use", ago(now, 115), { tool_name: "Read" }),
    hook("demo-s5", "stop", ago(now, 100)),
    hook("demo-s5", "session-end", ago(now, 90)),
    // demo-s4: idle after a stop
    hook("demo-s4", "session-start", ago(now, 60)),
    hook("demo-s4", "user-prompt-submit", ago(now, 58)),
    hook("demo-s4", "pre-tool-use", ago(now, 57), { tool_name: "Edit" }),
    hook("demo-s4", "post-tool-use", ago(now, 56), { tool_name: "Edit" }),
    hook("demo-s4", "stop", ago(now, 20)),
    // demo-s1: working
    hook("demo-s1", "session-start", ago(now, 45)),
    hook("demo-s1", "user-prompt-submit", ago(now, 44)),
    hook("demo-s1", "pre-tool-use", ago(now, 40), { tool_name: "Read" }),
    hook("demo-s1", "post-tool-use", ago(now, 39), { tool_name: "Read" }),
    hook("demo-s1", "pre-tool-use", ago(now, 1), { tool_name: "Edit" }),
    // demo-s3: stuck by three failures in a row
    hook("demo-s3", "session-start", ago(now, 30)),
    hook("demo-s3", "user-prompt-submit", ago(now, 29)),
    hook("demo-s3", "pre-tool-use", ago(now, 6), { tool_name: "Bash" }),
    hook("demo-s3", "post-tool-use-failure", ago(now, 5), { tool_name: "Bash", error: "demo error" }),
    hook("demo-s3", "post-tool-use-failure", ago(now, 4), { tool_name: "Bash", error: "demo error" }),
    hook("demo-s3", "post-tool-use-failure", ago(now, 3), { tool_name: "Bash", error: "demo error" }),
    // demo-s2: waits on a permission prompt
    hook("demo-s2", "session-start", ago(now, 25)),
    hook("demo-s2", "user-prompt-submit", ago(now, 24)),
    hook("demo-s2", "pre-tool-use", ago(now, 4), { tool_name: "Bash" }),
    hook("demo-s2", "permission-request", ago(now, 3), { tool_name: "Bash" }),
    hook("demo-s2", "notification", ago(now, 3), { notification_type: "permission_prompt", message: "Demo: permission needed to run a demo command" }),
  ];
  QUIET.forEach((_, i) => { // quiet sessions: one turn long ago, then idle
    const id = `demo-q${i + 1}`;
    records.push(hook(id, "session-start", ago(now, 80 - i)), hook(id, "user-prompt-submit", ago(now, 79 - i)), hook(id, "stop", ago(now, 70 - i)));
  });
  records.sort((a, b) => a.at.getTime() - b.at.getTime());
  records.push({ type: "orchestrator.agents", source: "demo-company", at: ago(now, 2), data: demoAgents() });
  records.push({ type: "orchestrator.agents", source: "demo-company", at: ago(now, 2), data: demoStudio() });
  return records;
}

/** The content of <home>/sensors/rate-limits.json, with fake percentages. */
export function demoRateLimits(now: Date): { ts: string; rate_limits: Record<string, { used_percentage: number; resets_at: number }> } {
  const secs = Math.floor(now.getTime() / 1000);
  return {
    ts: now.toISOString(),
    rate_limits: {
      five_hour: { used_percentage: 42, resets_at: secs + 3 * 3600 },
      seven_day: { used_percentage: 17, resets_at: secs + 4 * 86400 },
    },
  };
}

// One turn of the cycle: [session, hook event, extra fields]. After the seed (s2 waits, s3 is stuck, s4 is idle)
// the cycle clears the permission prompt, recovers s3, and raises a new prompt at step 9, so a needs-you item
// appears and clears. A step of 20 repeats forever.
type Turn = [string, string, Record<string, unknown>?];
const CYCLE: Turn[] = [
  ["demo-s2", "post-tool-use", { tool_name: "Bash" }], // permission granted, the tool runs
  ["demo-s1", "pre-tool-use", { tool_name: "Read" }],
  ["demo-s1", "post-tool-use", { tool_name: "Read" }],
  ["demo-s4", "user-prompt-submit"],
  ["demo-s4", "pre-tool-use", { tool_name: "Edit" }],
  ["demo-s4", "post-tool-use", { tool_name: "Edit" }],
  ["demo-s3", "post-tool-use", { tool_name: "Bash" }], // recovery
  ["demo-s2", "user-prompt-submit"],
  ["demo-s2", "pre-tool-use", { tool_name: "Write" }],
  ["demo-s2", "permission-request", { tool_name: "Write" }], // needs you again
  ["demo-s2", "notification", { notification_type: "permission_prompt", message: "Demo: permission needed to write a demo file" }],
  ["demo-s1", "pre-tool-use", { tool_name: "Edit" }],
  ["demo-s1", "post-tool-use", { tool_name: "Edit" }],
  ["demo-s4", "stop"],
  ["demo-s3", "user-prompt-submit"],
  ["demo-s3", "post-tool-use-failure", { tool_name: "Bash", error: "demo error" }],
  ["demo-s3", "post-tool-use-failure", { tool_name: "Bash", error: "demo error" }],
  ["demo-s3", "post-tool-use-failure", { tool_name: "Bash", error: "demo error" }], // stuck
  ["demo-s1", "stop"],
  ["demo-s1", "user-prompt-submit"],
];

/** The n-th step (from 0) of the endless cycle the live writer appends: one hook record. Every other turn of
 * the cycle, step 12 also records a direct contact with demo-s1 (P1-077, the shape the cockpit chat journals),
 * so the red link appears for a minute and then fades. */
export function demoStep(n: number, now: Date): DemoRecord[] {
  const i = ((Math.trunc(n) % CYCLE.length) + CYCLE.length) % CYCLE.length;
  const [session, event, extra] = CYCLE[i]!;
  const out = [hook(session, event, now, extra)];
  if (i === 12 && Math.floor(Math.trunc(n) / CYCLE.length) % 2 === 0) out.push({ type: "contact.direct", source: "zenarch", at: now, data: { target: "s:demo-s1", via: "chat" } });
  return out;
}

export const DEMO_SESSIONS: readonly string[] = SESSIONS;
