// Risk level of one tool request (P2-021, design docs/design/P2-030-policy-engine.md). Pure and table
// driven: no file, clock or network access. Zero dependencies, so the policy hook can run it with `node`
// alone and the server imports the same code. L4 (the fixed deny list) is decided by the policy engine.
// Tool names (Claude Code, read 15/12/2026): https://code.claude.com/docs/en/tools-reference , "Tools reference".

import { spendsMoney } from "./spend.mjs";

/** The five levels, lowest first. */
export const LEVELS = ["L0", "L1", "L2", "L3", "L4"];

/** The higher of two levels. */
export const higher = (a, b) => (LEVELS.indexOf(a) >= LEVELS.indexOf(b) ? a : b);

// Tools that only read or plan. Anything not listed here or below is L2.
const READ_TOOLS = new Set(["Read", "Glob", "Grep", "LSP", "ToolSearch", "TodoWrite", "Agent", "AskUserQuestion", "EnterPlanMode", "ExitPlanMode",
  "ListMcpResourcesTool", "ReadMcpResourceTool", "TaskCreate", "TaskGet", "TaskList", "TaskUpdate"]);
const EDIT_TOOLS = new Set(["Edit", "MultiEdit", "Write", "NotebookEdit"]);
const WEB_TOOLS = new Set(["WebFetch", "WebSearch"]);
export const SHELL_TOOLS = new Set(["Bash", "PowerShell"]);

// The permission and hook settings of agent tools. Changing them is L3 (change-security-settings).
const SECURITY_FILES = [/\/\.claude\/settings(\.local)?\.json$/i, /\/managed-settings\.json$/i, /\/\.gemini\/settings\.json$/i, /\/\.codex\/config\.toml$/i];

/** A path with `/` separators, `~`, `$HOME` and `%USERPROFILE%` expanded, made absolute against `cwd`. Pure. */
export function normPath(p, cwd = "/", home = "/") {
  const homeN = slashes(home);
  let s = slashes(String(p).trim().replace(/^["']|["']$/g, ""));
  s = s.replace(/^(~|\$HOME|\$\{HOME\}|%USERPROFILE%|\$env:USERPROFILE)(?=\/|$)/i, homeN);
  if (!/^(\/|[a-z]:\/)/i.test(s)) s = `${slashes(cwd)}/${s}`;
  const drive = /^[a-z]:/i.test(s) ? s.slice(0, 2).toLowerCase() : "";
  const out = [];
  for (const part of s.slice(drive.length).split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return `${drive}/${out.join("/")}`;
}

function slashes(p) {
  const s = String(p).replace(/\\/g, "/").replace(/\/+$/, "") || "/";
  return /^[a-z]:$/i.test(s) ? `${s}/` : s;
}

/** True when `p` is `dir` or inside it. Windows drive paths compare without case. Both from normPath. */
export function isInside(p, dir) {
  const win = /^[a-z]:/i.test(p);
  const a = win ? p.toLowerCase() : p;
  const b = win ? dir.toLowerCase() : dir;
  return a === b || a.startsWith(b.endsWith("/") ? b : `${b}/`); // a root (`/`, `c:/`) ends in `/` already (#788)
}

/** True when the normalized path is the settings file of an agent tool. */
export const isSecurityFile = (p) => SECURITY_FILES.some((re) => re.test(p));

function result(level, kind, why) {
  return { level, kind, why };
}

/**
 * The level, kind of action and reason for one request:
 * `{ tool, input, cwd, home }`, with `options.spend` the tool names the human marks as spending money,
 * and `options.shell` a classifier for one shell command (P2-111); without it a shell command is L2.
 */
export function classify(request, options = {}) {
  const tool = typeof request.tool === "string" ? request.tool : "";
  const input = request.input !== null && typeof request.input === "object" ? request.input : {};
  const cwd = request.cwd || "/";
  const home = request.home || "/";
  if ((options.spend ?? []).includes(tool)) return result("L3", "spend", `${tool} is marked as spending money`);
  if (SHELL_TOOLS.has(tool)) {
    const command = typeof input.command === "string" ? input.command : "";
    return options.shell ? options.shell(command, { cwd, home, tool }) : result("L2", "run-shell", "a shell command");
  }
  if (READ_TOOLS.has(tool)) return result("L0", "read", "reads only");
  if (EDIT_TOOLS.has(tool)) {
    const raw = input.file_path ?? input.notebook_path;
    if (typeof raw !== "string" || raw === "") return result("L2", "edit-project-files", "an edit with no file path");
    const file = normPath(raw, cwd, home);
    if (isSecurityFile(file)) return result("L3", "change-security-settings", "changes the permissions or hooks of an agent tool");
    if (!isInside(file, normPath(cwd, "/", home))) return result("L2", "edit-project-files", "writes outside the project");
    return result("L1", "edit-project-files", "edits a file in the project");
  }
  if (WEB_TOOLS.has(tool)) return result("L2", "fetch-web", "reaches the web");
  if (tool === "mcp__zenarch__channel_send") return result("L2", "send-message", "sends a message to a chat channel");
  if (tool === "mcp__zenarch__webhook_send") return result("L2", "send-message", "sends a message to a webhook destination");
  if (tool === "mcp__zenarch__claude_connect") return result("L2", "change-security-settings", "connects Claude Code: adds ZenArch hooks to its settings");
  if (tool === "mcp__zenarch__claude_connect-undo") return result("L2", "change-security-settings", "undoes the connect: puts back the settings of Claude Code from the backup");
  if (tool === "mcp__zenarch__app_start") return result("L2", "run-shell", "starts an installed gateway app on this PC");
  if (tool === "mcp__zenarch__repair_share") return result("L3", "publish", "opens a public issue on the project's page");
  if (tool === "mcp__zenarch__repo_act") return result("L3", "publish", "comments, opens an Issue, assigns or labels on a shared repo");
  if (spendsMoney(tool)) return result("L3", "spend", "the name of this tool says it spends or moves money");
  if (tool.startsWith("mcp__")) return result("L2", "call-mcp-tool", "calls an MCP tool");
  return result("L2", "run-shell", "an action the table does not know");
}
