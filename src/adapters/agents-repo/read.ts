// Reads one shared agents repo through `gh api --method GET` (P5-054, design docs/design/P5-051-agents-repo.md).
// Memory only: nothing from the repo is written anywhere. Every path is built here from allow-list patterns and
// the validated repo name; repo content is parsed as text and never reaches an argument list.
import { type DomainRow, parseDomains } from "../../core/agents-domains.ts";
import { type AgentEntry, agentCards, MAX_TEXT } from "../../core/agents-registry.ts";
import { REPO_NAME } from "../../core/agents-repos.ts";
import { type Kanban, parseKanban } from "../../core/mission-kanban.ts";
import type { Gh } from "../../core/repair/share-gh.ts";

export type RepoState = "ok" | "lost" | "no-gh" | "not-signed-in";
export interface BoardIssue { number: number; title: string; url: string; createdAt: string; author: string }
/** An Issue of the `ready` and `proposal` lists: the labels and the assignee logins too; never the body (P5-066). */
export interface RepoIssue extends BoardIssue { labels: string[]; assignees: string[] }
export interface RepoView { repo: string; state: RepoState; readAt?: string; agents: AgentEntry[]; domains: DomainRow[]; missions: Kanban[]; needsBoard: BoardIssue[]; fetchLocal: BoardIssue[]; ready: RepoIssue[]; proposals: RepoIssue[]; notes: string[] }

export const MAX_FILES = 40;
/** The note of a read whose needs-board Issues did not come in. */
export const ISSUES_UNREAD = "Issues could not be read";
const TRUNCATED = "the tree of the repo is too big: some files may be missing";
// The only files ever asked for. A name starts with a letter, digit, _ or -, so no `..`.
const FILE = /^(REGISTRY\.md|DOMAINS\.md|agents\/[A-Za-z0-9_-][A-Za-z0-9._-]*\.md|missions\/[A-Za-z0-9_-][A-Za-z0-9._-]*\/kanban\.md)$/;
// The same filter runs on the gh side so a big tree or Issue bodies never reach us (gh output is capped at 256 KB).
const TREE_JQ = '{sha: .sha, truncated: .truncated, tree: [.tree[] | select(.type == "blob" and (.path | test("^(REGISTRY\\\\.md|DOMAINS\\\\.md|agents/[^/]+\\\\.md|missions/[^/]+/kanban\\\\.md)$"))) | {path: .path, size: .size}]}';
const ISSUES_JQ = "[.[] | {number: .number, title: .title, html_url: .html_url, created_at: .created_at, user: {login: .user.login}, labels: [(.labels // [])[] | .name], assignees: [(.assignees // [])[] | .login], pull_request: (.pull_request != null)}]";

const get = (endpoint: string, ...more: string[]): string[] => ["api", "--method", "GET", ...more, endpoint];
const json = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    // silent: not JSON gives undefined; the caller treats it as a lost read
    return undefined;
  }
};
const str = (v: unknown, max: number): string | undefined => (typeof v === "string" && v !== "" ? v.slice(0, max) : undefined);

export class AgentsRepoReader {
  readonly #gh: Gh;
  readonly #now: () => Date;
  readonly #last = new Map<string, { sha?: string; view: RepoView }>();

  constructor(gh: Gh, now: () => Date = () => new Date()) {
    this.#gh = gh;
    this.#now = now;
  }

  /** Forget the repos that are no longer named. */
  keepOnly(repos: readonly string[]): void {
    for (const r of [...this.#last.keys()]) if (!repos.includes(r)) this.#last.delete(r);
  }

  /** One read. Never throws. A failure keeps the last good data under the new state. */
  async read(repo: string): Promise<RepoView> {
    const before = this.#last.get(repo);
    const failed = (state: RepoState): RepoView => {
      const view = { ...(before?.view ?? { repo, agents: [], domains: [], missions: [], needsBoard: [], fetchLocal: [], ready: [], proposals: [], notes: [] }), state };
      this.#last.set(repo, { ...(before?.sha === undefined ? {} : { sha: before.sha }), view });
      return view;
    };
    if (!REPO_NAME.test(repo)) return failed("lost");
    // `gh help exit-codes` (checked on this PC, 18/12/2026): 4 = the command requires authentication.
    const state = (code: number | "lost" | "missing"): RepoState => (code === "missing" ? "no-gh" : code === 4 ? "not-signed-in" : "lost");
    try {
      const tree = await this.#gh(get(`repos/${repo}/git/trees/HEAD?recursive=1`, "--jq", TREE_JQ));
      if (tree.code !== 0) return failed(state(tree.code));
      const t = json(tree.out) as { sha?: unknown; truncated?: unknown; tree?: unknown } | undefined;
      const sha = str(t?.sha, 64);
      if (sha === undefined || !Array.isArray(t?.tree)) return failed("lost");
      const notes: string[] = t?.truncated === true ? [TRUNCATED] : [];
      let { agents, domains, missions } = before?.sha === sha ? before.view : { agents: [] as AgentEntry[], domains: [] as DomainRow[], missions: [] as Kanban[] };
      let complete = true;
      if (before?.sha !== sha) {
        const paths: string[] = [];
        for (const e of t.tree as { path?: unknown; size?: unknown }[]) {
          if (typeof e.path !== "string" || !FILE.test(e.path) || e.path.toLowerCase() === "agents/_template.md") continue;
          if (typeof e.size === "number" && e.size > MAX_TEXT) notes.push(`${e.path} is over 256 KB and was skipped`);
          else paths.push(e.path);
        }
        paths.sort((a, b) => Number(b === "REGISTRY.md") - Number(a === "REGISTRY.md") || (a < b ? -1 : 1));
        if (paths.length > MAX_FILES) notes.push(`only ${MAX_FILES} files are read, ${paths.length - MAX_FILES} were skipped`);
        const texts: { path: string; text: string }[] = [];
        for (const path of paths.slice(0, MAX_FILES)) {
          const r = await this.#gh(get(`repos/${repo}/contents/${path}`, "-H", "Accept: application/vnd.github.raw"));
          if (r.code === 0) texts.push({ path, text: r.out });
          else {
            complete = false;
            notes.push(`${path} could not be read`);
          }
        }
        agents = agentCards(texts.find((x) => x.path === "REGISTRY.md")?.text, texts.filter((x) => x.path.startsWith("agents/")));
        domains = parseDomains(texts.find((x) => x.path === "DOMAINS.md")?.text);
        missions = texts.filter((x) => x.path.endsWith("/kanban.md")).map((x) => parseKanban(x.text, x.path));
      } else notes.push(...before.view.notes.filter((n) => !n.startsWith("Issues") && n !== TRUNCATED));
      const issues = await this.#issues(repo, "needs-board");
      if (issues === undefined) notes.push(ISSUES_UNREAD);
      // A repo without the `fetch-local` label answers with an empty list or a 404: that is no failure and no note.
      const fetches = await this.#issues(repo, "fetch-local");
      // One call per label. A failed one keeps the last good list and adds one note.
      const ready = await this.#issues(repo, "ready", true), proposals = await this.#issues(repo, "proposal", true);
      if (ready === undefined || proposals === undefined) notes.push("Issues of the labels ready and proposal could not be read");
      const view: RepoView = {
        repo, state: "ok", readAt: this.#now().toISOString(), agents, domains, missions, needsBoard: issues ?? before?.view.needsBoard ?? [], fetchLocal: fetches ?? before?.view.fetchLocal ?? [],
        ready: ready ?? before?.view.ready ?? [], proposals: proposals ?? before?.view.proposals ?? [], notes,
      };
      this.#last.set(repo, { ...(complete ? { sha } : {}), view });
      return view;
    } catch {
      // silent: a fault in the read leaves the last good data under the state "lost"; nothing of the repo is logged
      return failed("lost");
    }
  }

  async #issues(repo: string, label: "needs-board" | "fetch-local", rich?: false): Promise<BoardIssue[] | undefined>;
  async #issues(repo: string, label: "ready" | "proposal", rich: true): Promise<RepoIssue[] | undefined>;
  async #issues(repo: string, label: string, rich?: boolean): Promise<RepoIssue[] | BoardIssue[] | undefined> {
    const r = await this.#gh(get(`repos/${repo}/issues?labels=${label}&state=open&per_page=50`, "--jq", ISSUES_JQ));
    const list = r.code === 0 ? json(r.out) : undefined;
    if (!Array.isArray(list)) return undefined;
    const out: RepoIssue[] = [];
    const names = (v: unknown, key: string): string[] => (Array.isArray(v) ? v.map((x) => str(typeof x === "string" ? x : (x as Record<string, unknown> | null)?.[key], 80)).filter((x): x is string => x !== undefined).slice(0, 20) : []);
    for (const i of list as Record<string, unknown>[]) {
      const url = str(i["html_url"], 300), title = str(i["title"], 200), createdAt = str(i["created_at"], 40), author = str((i["user"] as { login?: unknown } | null)?.login, 80);
      if (i["pull_request"] || typeof i["number"] !== "number" || !Number.isInteger(i["number"]) || title === undefined || createdAt === undefined || author === undefined) continue;
      // GitHub writes the repo in its own letter case, which may differ from the name saved in Settings.
      if (url?.toLowerCase().startsWith(`https://github.com/${repo}/issues/`.toLowerCase()) !== true) continue;
      const base: BoardIssue = { number: i["number"], title, url, createdAt, author };
      out.push(rich ? { ...base, labels: names(i["labels"], "name"), assignees: names(i["assignees"], "login") } : (base as RepoIssue));
    }
    return out;
  }
}
