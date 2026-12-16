// Files that another program runs or loads later (P4-065). An edit to one of them is not "easy to undo": it waits
// and then acts outside the edit, so trusting a folder does not cover it and the edit still asks. The one list.
// It only tightens: nothing is allowed because of it. Pure, zero dependencies: the policy engine uses it.

/** A folder or file name, at any depth of the path, and why it is here. */
export const RUNS_LATER = Object.freeze([
  { name: ".git", why: "Git runs its hooks, and its config can name programs; a .git file points to another such folder" },
  { name: ".husky", why: "Git hooks kept in the project" },
  { name: ".claude", why: "hooks, commands, agents and skills that the agent tool loads" },
  { name: ".gemini", why: "the same for another agent tool" },
  { name: ".codex", why: "the same for another agent tool" },
  { name: ".cursor", why: "the MCP servers, rules and hooks that an editor with an agent loads" },
  { name: ".mcp.json", why: "the programs an agent tool starts as MCP servers" },
  { name: ".vscode", why: "editor tasks, some on folder open, and settings that name programs" },
  { name: ".idea", why: "run configurations and tool settings that name programs" },
  { name: ".envrc", why: "direnv runs it when a shell enters the folder" },
]);

const NAMES = new Set(RUNS_LATER.map((e) => e.name));

// One part of a path as Windows and macOS would open it: no case, no invisible characters, no stream name after
// ":", no trailing dots or spaces. The same on every system: at worst an edit asks once more.
const plain = (part) => part.replace(/\p{Cf}/gu, "").replace(/:.*$/, "").replace(/[. ]+$/, "").toLowerCase();

/** True when a part of the path (from normPath, so `..` and slashes are settled) is in the list, or is a Windows
 *  short name such as `GIT~1`, which can stand for any of them. */
export const runsLater = (file) => file.split("/").some((part) => NAMES.has(plain(part)) || /~\d/.test(part));
