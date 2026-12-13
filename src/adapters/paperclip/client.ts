// Read-only client for a local Paperclip server: GET only, loopback only, with a timeout.
// In the local_trusted mode (GET /api/health, deploymentMode) reads on 127.0.0.1 need no login,
// so this client sends no key, token or cookie (AGENTS.md rule 4). Routes: issue #56.

import type { AgentSnapshot } from "../../core/agents.ts";
import { toSnapshot } from "./normalize.ts";

export const DEFAULT_BASE_URL = "http://127.0.0.1:3100";
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

export interface Company { id: string; name?: string; status?: string }

export class PaperclipClient {
  readonly base: URL;
  readonly timeoutMs: number;

  constructor(baseUrl = DEFAULT_BASE_URL, timeoutMs = 15_000) {
    this.base = new URL(baseUrl);
    if (this.base.protocol !== "http:" || !LOOPBACK.has(this.base.hostname)) {
      throw new Error("the Paperclip adapter reads only a loopback http address");
    }
    this.timeoutMs = timeoutMs;
  }

  async get(path: string): Promise<unknown> {
    const res = await fetch(new URL(`/api${path}`, this.base), { method: "GET", redirect: "error", signal: AbortSignal.timeout(this.timeoutMs) });
    if (!res.ok) throw new Error(`GET /api${path}: HTTP ${res.status}`);
    return res.json();
  }

  /** Companies by id and name only; archived or deleted ones are left out. */
  async companies(): Promise<Company[]> {
    const list = await this.get("/companies");
    if (!Array.isArray(list)) throw new Error("GET /api/companies: not a list");
    const out: Company[] = [];
    for (const item of list as Record<string, unknown>[]) {
      if (typeof item?.["id"] !== "string") continue;
      const status = typeof item["status"] === "string" ? item["status"] : undefined;
      if (status !== undefined && status !== "active") continue;
      out.push({ id: item["id"], ...(typeof item["name"] === "string" && { name: item["name"] }) });
    }
    return out;
  }

  /** One snapshot of a company: agents, open issues, live runs and pending approvals. */
  async snapshot(company: Company): Promise<AgentSnapshot> {
    const c = `/companies/${encodeURIComponent(company.id)}`;
    const [agents, issues, runs, approvals] = await Promise.all([this.get(`${c}/agents`), this.get(`${c}/issues`), this.get(`${c}/live-runs`), this.get(`${c}/approvals`)]);
    return toSnapshot(company, agents, issues, runs, approvals);
  }
}
