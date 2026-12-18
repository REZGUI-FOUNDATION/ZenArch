// The action `repo.act` (P5-068): the board acts on a shared agents repo from the cockpit, through `gh`, signed in by
// the human. Four verbs, only these endpoints, built here from checked parts. The text goes to `gh` on stdin (never in
// an argument, never in a log); the audit keeps the kind, the repo, the verb, the number and the label or login.
import type { ActionEnvelope } from "./actions.ts";
import { readAgentsRepos } from "./agents-repos.ts";
import type { Handler } from "./request-action.ts";
import type { Gh } from "./repair/share-gh.ts";
import { evaluate } from "../sensors/policy-engine.mjs";
import type { PolicyDecision } from "../sensors/policy-engine.mjs";
import { loadPolicySettings } from "../sensors/policy-settings.mjs";

/** The call to make: arguments for `gh api`, and the JSON that goes in on stdin. Pure. */
export function ghCall(repo: string, p: Record<string, unknown>): { args: string[]; input?: string } {
  const issue = `repos/${repo}/issues`;
  const post = (path: string, doc: unknown) => ({ args: ["api", "--method", "POST", path, "--input", "-"], input: JSON.stringify(doc) });
  switch (p["verb"]) {
    case "comment": return post(`${issue}/${p["number"]}/comments`, { body: p["body"] });
    case "create": return post(issue, { title: p["title"], body: p["body"] ?? "", labels: ["ready"] });
    case "assign": return post(`${issue}/${p["number"]}/assignees`, { assignees: [p["login"]] });
    default: return p["remove"] === true ? { args: ["api", "--method", "DELETE", `${issue}/${p["number"]}/labels/${p["label"]}`] } : post(`${issue}/${p["number"]}/labels`, { labels: [p["label"]] });
  }
}

/** What the audit may keep of an act: no title, no body. */
export function auditOf(a: ActionEnvelope): Record<string, unknown> {
  const p = a.params;
  return { repo: a.target, verb: p["verb"], ...(p["number"] === undefined ? {} : { number: p["number"] }), ...(p["label"] === undefined ? {} : { label: p["label"] }), ...(p["login"] === undefined ? {} : { login: p["login"] }) };
}

/** Only the human, only a repo named in Settings; then the policy engine looks (deny lists, stop); the human's click answers its ask. */
export function decideRepoAct(home: string, a: ActionEnvelope): PolicyDecision {
  const say = (decision: PolicyDecision["decision"], rule: string, why: string): PolicyDecision => ({ decision, level: "L3", kind: "publish", rule, why });
  if (a.source.kind !== "human") return say("deny", "repo-act", "Refused: only the human acts on a shared repo from the cockpit.");
  if (!readAgentsRepos(home).repos.includes(a.target)) return say("deny", "repo", "Refused: this repo is not one of the repos named in Settings.");
  const loaded = loadPolicySettings(home);
  if (loaded.damaged.length > 0) return say("deny", "settings", `Refused: the ${loaded.damaged.join(", ")} settings are damaged.`);
  const policy = evaluate({ source: "human", agent: "human", trusted: false, mode: "normal", tool: "mcp__zenarch__repo_act", input: { repository: a.target, verb: a.params["verb"] }, data: home }, loaded.settings);
  return policy.decision === "deny" ? policy : say("ask", policy.rule, policy.why);
}

/** The handler: one `gh api` call. The error text of `gh` is dropped: it can name an account. */
export function repoActHandler(gh: Gh): Handler {
  return async (_home, a) => {
    const { args, input } = ghCall(a.target, a.params);
    const r = await gh(args, input);
    if (r.code !== 0) throw new Error(r.code === "missing" ? "gh is not installed" : r.code === "lost" ? "gh did not answer" : "GitHub refused the act, or gh is not signed in");
    if (a.params["verb"] !== "create") return { done: true };
    let doc: { number?: unknown; html_url?: unknown } = {};
    try {
      doc = JSON.parse(r.out) as typeof doc;
    } catch {
      // silent: the Issue was made; only its link is unknown
    }
    // GitHub answers with the repo's own letter case, which may differ from the name saved in Settings.
    const link = `https://github.com/${a.target}/issues/${String(doc.number)}`;
    const url = typeof doc.html_url === "string" && doc.html_url.toLowerCase() === link.toLowerCase() ? doc.html_url : undefined;
    return Number.isSafeInteger(doc.number) && url !== undefined ? { done: true, number: doc.number, url } : { done: true };
  };
}
