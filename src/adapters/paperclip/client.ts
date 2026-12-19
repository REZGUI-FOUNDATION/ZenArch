// Read-only client for a local Paperclip server: GET only, loopback only, with a timeout.
// In the local_trusted mode (GET /api/health, deploymentMode) reads on 127.0.0.1 need no login,
// so this client sends no key, token or cookie (AGENTS.md rule 4). Routes: issue #56.

import type { AgentSnapshot } from "../../core/agents.ts";
import { toSnapshot } from "./normalize.ts";

export const DEFAULT_BASE_URL = "http://127.0.0.1:3100";
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

export interface Company { id: string; name?: string; status?: string }

/**
 * Only the open issues, in the lean list form, as many as one page allows (P6-163). Paperclip's GET /companies/:id/issues
 * takes `status` as a comma list, `view=index` (no description, no run lookups) and `limit` up to 1000 (default 500);
 * read in its server (paperclipai 2026.1207.0, routes/issues.js and services/issues.js) on 19/12/2026. On the board's PC
 * the plain list was 1.6 MB in about 2 s, this one 15 KB in about 65 ms, with the same open issues.
 * The statuses are Paperclip's ISSUE_STATUSES without the closed ones (done, cancelled), as normalize.ts counts them.
 */
export const OPEN_ISSUES_QUERY = "?status=backlog,todo,in_progress,in_review,blocked&view=index&limit=1000";
/**
 * The done issues, for the track record of each agent (audit 18/12/2026). Read only, at most once in DONE_REFRESH_MS:
 * on the board's PC 354 done issues were about 500 KB in 0.18 s (19/12/2026), too much for every 30 s poll. Only the
 * assignee of each is kept. More than 1000 done issues count as 1000 (one page).
 */
export const DONE_ISSUES_QUERY = "?status=done&view=index&limit=1000";
export const DONE_REFRESH_MS = 10 * 60_000;

export class PaperclipClient {
  readonly base: URL;
  readonly timeoutMs: number;
  readonly #done = new Map<string, { at: number; issues: unknown }>();

  constructor(baseUrl = DEFAULT_BASE_URL, timeoutMs = 15_000) {
    this.base = new URL(baseUrl);
    if (this.base.protocol !== "http:" || !LOOPBACK.has(this.base.hostname)) {
      throw new Error("the Paperclip adapter reads only a loopback http address");
    }
    this.timeoutMs = timeoutMs;
  }

  async get(path: string): Promise<unknown> {
    const res = await fetch(new URL(`/api${path}`, this.base), { method: "GET", redirect: "error", signal: AbortSignal.timeout(this.timeoutMs) });
    if (!res.ok) throw Object.assign(new Error(`GET /api${path}: HTTP ${res.status}`), { status: res.status });
    return res.json();
  }

  /** The open issues of a company. A Paperclip that refuses the query (HTTP 400, an older version) gets the plain list. */
  async openIssues(companyPath: string): Promise<unknown> {
    try {
      return await this.get(`${companyPath}/issues${OPEN_ISSUES_QUERY}`);
    } catch (e) {
      if ((e as { status?: unknown }).status !== 400) throw e;
      return this.get(`${companyPath}/issues`);
    }
  }

  /** The done issues of a company, read again after DONE_REFRESH_MS. A failure keeps the last list, or gives none:
   *  the track record is not worth a failed snapshot. */
  async doneIssues(companyPath: string, now: number = Date.now()): Promise<unknown> {
    const last = this.#done.get(companyPath);
    if (last !== undefined && now - last.at < DONE_REFRESH_MS) return last.issues;
    try {
      const issues = await this.get(`${companyPath}/issues${DONE_ISSUES_QUERY}`);
      this.#done.set(companyPath, { at: now, issues });
      return issues;
    } catch {
      // silent: the done counts only feed the track record; the snapshot goes on with the last counts or none
      return last?.issues;
    }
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
    const [agents, issues, runs, approvals, done] = await Promise.all([this.get(`${c}/agents`), this.openIssues(c), this.get(`${c}/live-runs`), this.get(`${c}/approvals`), this.doneIssues(c)]);
    return toSnapshot(company, agents, issues, runs, approvals, done);
  }
}
