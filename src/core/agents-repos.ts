// The shared agents repos the human named (P5-054): control/agents-repos.json, { "repos": ["owner/name"] }.
// None by default. A name that does not match is ignored with a note; at most MAX_REPOS are used.
import { AuditLog } from "./audit.ts";
import { DamagedDocument, readDoc, type Source, writeDoc } from "./control.ts";

export const MAX_REPOS = 10;
export const REPO_NAME = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

export function readAgentsRepos(home: string): { repos: string[]; notes: string[] } {
  const notes: string[] = [];
  let doc: unknown;
  try {
    doc = readDoc(home, "agents-repos");
  } catch (e) {
    if (!(e instanceof DamagedDocument)) throw e;
    return { repos: [], notes: [e.message] };
  }
  const list = (doc as { repos?: unknown } | undefined)?.repos;
  const repos: string[] = [];
  for (const r of Array.isArray(list) ? list : []) {
    if (typeof r !== "string" || !REPO_NAME.test(r)) notes.push("a repo name is not owner/name and was ignored");
    else if (!repos.includes(r)) repos.push(r);
  }
  if (repos.length > MAX_REPOS) notes.push(`only the first ${MAX_REPOS} repos are read`);
  return { repos: repos.slice(0, MAX_REPOS), notes };
}

/**
 * Replace the list of names (P5-060). Only the human; a refused change is audited. Every name must be owner/name, at
 * most MAX_REPOS, and the whole change is refused if one is not (nothing half saved). The audit holds the names and
 * the source only: nothing the repos hold.
 */
export function saveAgentsRepos(home: string, source: Source, repos: unknown, now: Date = new Date()): string[] {
  const audit = new AuditLog(home);
  const who = `${source.kind}${source.id ? `:${source.id}` : ""}`;
  if (source.kind !== "human") {
    audit.append({ actor: who, action: "agents-repos.refused", detail: { reason: "only the human names the agents repos" } }, { at: now });
    throw new Error(`the agents repos can only be named by the human, not by ${source.kind}`);
  }
  if (!Array.isArray(repos) || repos.some((r) => typeof r !== "string" || !REPO_NAME.test(r))) throw new Error("every repo must be written owner/name");
  const after = [...new Set(repos as string[])];
  if (after.length > MAX_REPOS) throw new Error(`at most ${MAX_REPOS} repos`);
  const before = readAgentsRepos(home).repos;
  writeDoc(home, "agents-repos", { v: 1, repos: after } as { v: number });
  audit.append({ actor: who, action: "agents-repos.save", detail: { before, after, source: who } }, { at: now });
  return after;
}
