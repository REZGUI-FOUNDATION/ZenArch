// The situation report in the centre of layout A (phase 1: read only, part 1.6 data). Pure.
// A session is quiet when it is idle and did nothing in the window; quiet ones are only counted.
import type { Sitrep, SitrepSession } from "./api.ts";

/** `lostSince`: the company stopped answering then; its agents' last states are old, so they are counted as unknown. */
export interface CompanyLine { key: string; name: string; total: number; working: number; stuck: number; idle: number; seenAt: string; lostSince?: string }

export interface Report {
  active: SitrepSession[];
  quiet: number;
  prompts: number;
  toolCalls: number;
  toolFailures: number;
  files: number;
  companies: CompanyLine[];
}

const quiet = (x: SitrepSession) => x.state === "idle" && x.prompts === 0 && x.toolCalls === 0 && x.filesChanged.length === 0 && x.ask === undefined;

export function summarize(s: Sitrep): Report {
  const live = s.sessions.filter((x) => !x.ended);
  const sum = (f: (x: SitrepSession) => number) => s.sessions.reduce((n, x) => n + f(x), 0);
  return {
    active: live.filter((x) => !quiet(x)).sort((a, b) => b.toolCalls - a.toolCalls || a.session.localeCompare(b.session)),
    quiet: live.filter(quiet).length,
    prompts: sum((x) => x.prompts),
    toolCalls: sum((x) => x.toolCalls),
    toolFailures: sum((x) => x.toolFailures),
    files: new Set(s.sessions.flatMap((x) => x.filesChanged)).size,
    companies: s.agents.map((c) => {
      const agents = c.agents.filter((a) => !a.ended);
      const n = (state: string) => agents.filter((a) => a.state === state).length;
      const line = { key: `${c.source}:${c.company}`, name: c.companyName ?? c.company, total: agents.length, working: n("working"), stuck: n("stuck"), idle: n("idle"), seenAt: c.seenAt };
      return c.unreachableSince === undefined ? line : { ...line, lostSince: c.unreachableSince };
    }),
  };
}
