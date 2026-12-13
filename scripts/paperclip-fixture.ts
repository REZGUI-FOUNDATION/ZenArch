// Record one redacted fixture from a local Paperclip (GET only): node scripts/paperclip-fixture.ts <companyId> <out.json> [baseUrl]
// Only allow-listed fields are kept (normalize.ts), and every id is replaced by a stable alias (agent-1, issue-1...).
import { writeFileSync } from "node:fs";
import { pickAgents, pickApprovals, pickIssues, pickRuns } from "../src/adapters/paperclip/normalize.ts";

const [companyId, out, base = "http://127.0.0.1:3100"] = process.argv.slice(2);
if (!companyId || !out) throw new Error("usage: node scripts/paperclip-fixture.ts <companyId> <out.json> [baseUrl]");
const host = new URL(base).hostname;
if (!["127.0.0.1", "localhost", "[::1]"].includes(host)) throw new Error("only a loopback Paperclip is read");

const get = async (path: string): Promise<unknown> => {
  const res = await fetch(new URL(`/api${path}`, base), { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`GET ${path}: HTTP ${res.status}`);
  return res.json();
};
const c = encodeURIComponent(companyId);
const companies = (await get("/companies")) as { id?: unknown; name?: unknown }[];
const name = companies.find((x) => x.id === companyId)?.name;
const raw = {
  agents: pickAgents(await get(`/companies/${c}/agents`)),
  issues: pickIssues(await get(`/companies/${c}/issues`)),
  runs: pickRuns(await get(`/companies/${c}/live-runs`)),
  approvals: pickApprovals(await get(`/companies/${c}/approvals`)),
};
const aliases = new Map<string, string>([[companyId, "company-1"]]);
const alias = (id: string, kind: string): string => {
  let a = aliases.get(id);
  if (!a) aliases.set(id, (a = `${kind}-${[...aliases.values()].filter((v) => v.startsWith(`${kind}-`)).length + 1}`));
  return a;
};
for (const a of raw.agents) a.id = alias(a.id, "agent");
for (const a of raw.agents) if (a.reportsTo) a.reportsTo = alias(a.reportsTo, "agent");
for (const i of raw.issues) { i.id = alias(i.id, "issue"); if (i.assigneeAgentId) i.assigneeAgentId = alias(i.assigneeAgentId, "agent"); }
for (const r of raw.runs) { r.id = alias(r.id, "run"); if (r.agentId) r.agentId = alias(r.agentId, "agent"); }
for (const a of raw.approvals) a.id = alias(a.id, "approval");
const fixture = { recordedAt: new Date().toISOString(), company: { id: "company-1", ...(typeof name === "string" && { name }) }, ...raw };
writeFileSync(out, `${JSON.stringify(fixture, null, 2)}\n`);
console.log(`wrote ${out}: ${raw.agents.length} agents, ${raw.issues.length} issues, ${raw.runs.length} live runs, ${raw.approvals.length} approvals`);
