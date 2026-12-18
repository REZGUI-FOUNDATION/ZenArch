// The shared agents repos the human named (P5-054): control/agents-repos.json, { "repos": ["owner/name"] }.
// None by default. A name that does not match is ignored with a note; at most MAX_REPOS are used.
import { DamagedDocument, readDoc } from "./control.ts";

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
