// Risk level of one shell command line (P2-111): split it, classify each simple command from a table, keep
// the highest level. A line that cannot be split safely is L2 or higher, never lower. Pure, zero dependencies.
import { higher, isInside, isSecurityFile, normPath } from "./risk.mjs";
import { commandName, splitShell, stripWrappers } from "./shell.mjs";

// Commands that only read or print. A redirect to a file makes any of them a write (L2).
const READ = new Set([
  "ls", "dir", "cat", "type", "head", "tail", "less", "more", "grep", "egrep", "fgrep", "rg", "wc", "pwd", "echo", "printf",
  "which", "where", "whoami", "date", "stat", "file", "tree", "du", "df", "diff", "cmp", "uniq", "cut", "tr", "basename",
  "dirname", "realpath", "readlink", "true", "false", "test", "[", "cd", "pushd", "popd", "jq", "nl", "column",
  "get-content", "gc", "get-childitem", "gci", "get-location", "gl", "select-string", "sls", "get-item", "gi", "test-path",
  "write-output", "write-host", "resolve-path", "measure-object", "get-command", "set-location", "sl",
]);
const GIT_READ = new Set(["status", "log", "diff", "show", "rev-parse", "ls-files", "blame", "describe", "grep", "shortlog", "reflog"]);
const DELETE = new Set(["rm", "rmdir", "del", "erase", "rd", "remove-item", "ri", "unlink", "shred"]);
const WEB = new Set(["curl", "wget", "invoke-webrequest", "iwr", "invoke-restmethod", "irm"]);
// Command name, then the words that make it a publish step.
const PUBLISH = [["npm", "publish"], ["pnpm", "publish"], ["yarn", "publish"], ["yarn", "npm", "publish"], ["cargo", "publish"], ["gem", "push"],
  ["twine", "upload"], ["gh", "release", "create"], ["docker", "push"], ["poetry", "publish"], ["vsce", "publish"], ["dotnet", "nuget", "push"]];

const GENERIC = new Set(["read", "run-shell"]);
const r = (level, kind, why) => ({ level, kind, why });

/** Classify one simple command (its words after the wrappers, and its redirect targets). */
export function classifyWords(words, redirects, cwd, home) {
  const w = stripWrappers(words);
  const name = commandName(w[0]);
  const args = w.slice(1);
  const project = normPath(cwd, "/", home);
  const files = redirects.filter((f) => !/^(\/dev\/null|\$null|nul)$/i.test(f));
  const paths = [...files, ...args.filter((a) => !a.startsWith("-"))].map((a) => normPath(a, cwd, home));
  const reads = READ.has(name) || (name === "find" && !args.some((a) => /^-(delete|exec|execdir|ok|okdir|fprint.*|fls)$/.test(a)));
  if (paths.some(isSecurityFile) && (!reads || files.length > 0)) return r("L3", "change-security-settings", "changes the permissions or hooks of an agent tool");
  if (w.length === 0) return files.length ? r("L2", "run-shell", "writes a file from the shell") : r("L0", "read", "an empty command");
  if (DELETE.has(name)) {
    const targets = args.filter((a) => !a.startsWith("-"));
    if (targets.some((t) => /[$`%]/.test(t.replace(/^(~|\$HOME|\$\{HOME\}|%USERPROFILE%)/i, "")))) return r("L3", "run-shell", "deletes a path it cannot resolve");
    if (targets.some((t) => !isInside(normPath(t, cwd, home), project))) return r("L3", "run-shell", "deletes outside the project");
    return r("L2", "run-shell", "deletes files in the project");
  }
  if (name === "git") return git(args, files);
  if (PUBLISH.some(([cmd, ...rest]) => cmd === name && rest.every((x, n) => args[n] === x))) return r("L2", "publish", "publishes a package or release");
  if (WEB.has(name)) return r("L2", "fetch-web", "reaches the web");
  if (reads) return files.length ? r("L2", "run-shell", "writes a file from the shell") : r("L0", "read", "reads only");
  return r("L2", "run-shell", "a shell command");
}

function git(args, files) {
  let n = 0;
  while (n < args.length && args[n].startsWith("-")) n += /^-[Cc]$/.test(args[n]) ? 2 : 1;
  const sub = args[n] ?? "";
  const rest = args.slice(n + 1);
  if (sub === "push") {
    const force = rest.some((a) => /^(-f|--force|--force-with-lease.*|--force-if-includes|--mirror|--delete|-d)$/.test(a) || /^\+/.test(a) || /^-[a-z]*f/.test(a));
    return force ? r("L3", "git-push", "rewrites or deletes remote history") : r("L2", "git-push", "pushes to a remote");
  }
  const reading = GIT_READ.has(sub) || ((sub === "branch" || sub === "tag" || sub === "remote") && rest.every((a) => /^(-a|-r|-v|-vv|-l|--list|--all)$/.test(a)));
  if (reading && files.length === 0) return r("L0", "read", "reads the git history");
  return r("L2", "run-shell", `git ${sub || "command"}`);
}

/** The level of a whole command line: the highest of its parts; L2 or higher when it cannot be split. */
export function classifyShell(command, { cwd = "/", home = "/", tool = "Bash" } = {}) {
  const split = splitShell(command, tool === "PowerShell" ? "powershell" : "bash");
  let best = r("L0", "read", "reads only");
  for (const part of split.commands) {
    const c = classifyWords(part.words, part.redirects, cwd, home);
    // Same level: a named kind (git-push, publish...) says more than "read" or "run-shell".
    if (c.level !== best.level ? higher(c.level, best.level) === c.level : GENERIC.has(best.kind) && !GENERIC.has(c.kind)) best = c;
  }
  if (!split.ok && higher(best.level, "L2") !== best.level) return r("L2", "run-shell", "a command that cannot be split safely");
  return best;
}
