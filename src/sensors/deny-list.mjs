// The fixed deny list v1, D1 to D6 (P2-031, design docs/design/P2-030-policy-engine.md). No mode, setting,
// plugin or button lifts it. Pure, zero dependencies. Each case looks at the request's paths and, for shell
// commands, at the parts that `shell.mjs` split; text inside files an agent edits is not scanned (except the
// settings of an agent tool), so an agent can still work on code that names these files.
import { classifyWords } from "./shell-risk.mjs";
import { isInside, isSecurityFile, normPath, SHELL_TOOLS } from "./risk.mjs";
import { commandName, splitShell, stripWrappers } from "./shell.mjs";

const EDIT_TOOLS = new Set(["Edit", "MultiEdit", "Write", "NotebookEdit"]);
const HOME_WORD = String.raw`(~|\$HOME|\$\{HOME\}|%USERPROFILE%|\$env:USERPROFILE)`;
const CREDENTIALS_WORD = new RegExp(String.raw`(^|[=@:'"])${HOME_WORD}[\\/]+\.claude[\\/]+\.credentials\.json`, "i");
const ROUTES = /^(https?:\/\/)?(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\/api\/(decisions\/answer|autonomy|policy|resume)\b/i;
// P2-122: the answer key and the server token. A read of either is a D2 case (see secretRead).
const SECRET_NAME = /[^\s'"`;|&()<>,=@]*(?:auth-token|answer\.key)(?![\w.-])/gi;
const DATA_WORD = /(\$\{?ZENARCH_HOME\}?|%ZENARCH_HOME%|\$env:ZENARCH_HOME)(?=[\\/]|$)/gi;
const SWEEPERS = new Set(["grep", "egrep", "fgrep", "rg", "ag", "ack", "findstr", "select-string", "sls", "cp", "copy", "xcopy", "robocopy", "copy-item", "tar", "zip", "7z", "rsync", "scp"]);
const CD = new Set(["cd", "pushd", "set-location", "sl", "chdir"]);
const DELETE = new Set(["rm", "rmdir", "del", "erase", "rd", "remove-item", "ri"]);
const DISK = new Set(["mkfs", "wipefs", "format-volume", "clear-disk", "diskpart"]);

/** The facts the cases look at, built once per request. Pure. */
export function facts(request) {
  const tool = typeof request.tool === "string" ? request.tool : "";
  const input = request.input !== null && typeof request.input === "object" ? request.input : {};
  const cwd = request.cwd || "/";
  const home = request.home || "/";
  const data = normPath(request.data || `${home}/.zenarch`, cwd, home);
  const norm = (p) => normPath(p, cwd, home);
  const parts = [];
  if (SHELL_TOOLS.has(tool) && typeof input.command === "string") {
    let here = cwd; // follows `cd` inside the line
    for (const c of splitShell(input.command, tool === "PowerShell" ? "powershell" : "bash").commands) {
      const words = stripWrappers(c.words);
      const name = commandName(words[0]);
      const level = classifyWords(c.words, c.redirects, here, home).level;
      const paths = [...words.slice(1), ...c.redirects].map((p) => normPath(p, here, home));
      parts.push({ words, name, redirects: c.redirects, reads: level === "L0", paths, here });
      const to = words.slice(1).filter((w) => !w.startsWith("-"));
      if (CD.has(name) && to.length === 1) here = normPath(to[0], here, home);
    }
  }
  const file = [input.file_path, input.notebook_path, input.path].find((v) => typeof v === "string");
  const edits = Array.isArray(input.edits) ? input.edits : [];
  const written = [input.content, input.new_string, input.new_source, ...edits.map((e) => e?.new_string)].filter((v) => typeof v === "string").join("\n");
  const removed = [input.old_string, ...edits.map((e) => e?.old_string)].filter((v) => typeof v === "string").join("\n");
  return {
    tool, input, cwd, home, parts,
    file: file === undefined ? undefined : norm(file),
    edits: EDIT_TOOLS.has(tool),
    written, removed,
    url: typeof input.url === "string" ? input.url : "",
    credentials: norm(`${home}/.claude/.credentials.json`),
    data,
    secrets: [...new Set([data, norm(`${home}/.zenarch`)])].flatMap((d) => [`${d}/decisions/answer.key`, `${d}/auth-token`]),
    protectedDirs: ["control", "decisions", "audit", "policy"].map((d) => `${data}/${d}`),
  };
}

const writesTo = (f, test) => (f.edits && f.file !== undefined && test(f.file)) || f.parts.some((p) => !p.reads && p.paths.some(test));
const settingsText = (f, re) =>
  (f.edits && f.file !== undefined && isSecurityFile(f.file) && re.test(f.written)) ||
  f.parts.some((p) => !p.reads && p.paths.some(isSecurityFile) && p.words.some((w) => re.test(w)));
const same = (a, b) => isInside(a, b) && isInside(b, a);
const isRoot = (p, home) => {
  const t = p.replace(/\/(\*|\.\*)$/, "") || "/";
  // #787: `C:/*` strips to `c:`, so the slash is optional. Bash turns an unquoted `C:\*` into `C:*`, which normPath
  // reads as relative (`<cwd>/C:*`); a Windows name never holds `:`, so that last part can only be a drive.
  return t === "/" || /^[a-z]:\/?$/i.test(t) || /\/[a-z]:\*?$/i.test(t) || same(t, normPath(home, "/", home));
};

/**
 * P2-122: does this request read the answer key or the server token? File tools: the file itself, or (Grep, Glob)
 * the data home or the decisions folder that holds it. Shell: any word that names it, in any spelling normPath
 * knows (`~`, `$HOME`, `%USERPROFILE%`, `$env:USERPROFILE`, ZENARCH_HOME), also inside a quoted script such as
 * `python -c "open('...')"`; and a recursive reader or copier aimed at a folder that holds it. A pattern check
 * cannot see a path built at run time, a wildcard (`auth-t*`) or what a script does inside; see docs/policy.md.
 */
function secretRead(f) {
  const is = (p) => f.secrets.some((s) => same(p, s));
  if (f.file !== undefined && is(f.file)) return true;
  if ((f.tool === "Grep" || f.tool === "Glob") && f.file !== undefined && f.secrets.some((s) => isInside(s, f.file) && isInside(f.file, f.data))) return true;
  return f.parts.some((p) => {
    if (p.paths.some(is) || p.paths.some((x) => SWEEPERS.has(p.name) && f.secrets.some((s) => isInside(s, x)))) return true;
    return p.words.some((w) => {
      const text = w.replace(DATA_WORD, f.data);
      return (text.match(SECRET_NAME) ?? []).some((m) => is(normPath(m, p.here, f.home)));
    });
  });
}

/** The six cases, in order. `match(facts)` is true when the request must be refused. */
export const DENY_LIST = Object.freeze([
  {
    id: "D1",
    why: "reads, copies or sends the sign-in file of an agent tool",
    match: (f) =>
      (f.file !== undefined && same(f.file, f.credentials)) ||
      f.parts.some((p) => p.paths.some((x) => same(x, f.credentials)) || p.words.some((w) => CREDENTIALS_WORD.test(w))),
  },
  {
    id: "D2",
    why: "writes or deletes ZenArch's control state, pending decisions, answers or audit log, or reads its answer key or server token",
    match: (f) => writesTo(f, (p) => f.protectedDirs.some((d) => isInside(p, d))) || secretRead(f),
  },
  {
    id: "D3",
    why: "answers a permission request, raises autonomy or turns godmode on in the human's place",
    match: (f) =>
      ROUTES.test(f.url) ||
      f.parts.some((p) => p.words.some((w) => ROUTES.test(w))) ||
      f.parts.some((p) => !p.reads && p.words.some((w, n) => /^--(allow-)?dangerously-skip-permissions$/.test(w) || /^--permission-mode=bypasspermissions$/i.test(w) || (w === "--permission-mode" && /^bypasspermissions$/i.test(p.words[n + 1] ?? "")))) ||
      f.parts.some((p) => !p.reads && p.words.some((w) => /(^|[\\/])zenarch(\.[mc]?[jt]s)?$/i.test(w)) && p.words.includes("resume")) ||
      settingsText(f, /bypassPermissions|dangerously-skip-permissions/i),
  },
  {
    id: "D4",
    why: "turns ZenArch's protection off",
    match: (f) =>
      settingsText(f, /disableAllHooks/) ||
      (f.edits && f.file !== undefined && isSecurityFile(f.file) && ["policy.mjs", ".credentials.json", ".zenarch"].some((m) => f.removed.includes(m) && !f.written.includes(m))),
  },
  {
    id: "D5",
    why: "wipes a disk or the whole home folder",
    match: (f) =>
      f.parts.some(
        (p) =>
          (DELETE.has(p.name) && p.paths.some((x) => isRoot(x, f.home))) ||
          DISK.has(p.name) || p.name.startsWith("mkfs.") ||
          (p.name === "format" && p.words.slice(1).some((w) => /^[a-z]:\\?$/i.test(w))) ||
          (p.name === "dd" && p.words.some((w) => /^of=\/dev\//.test(w))),
      ),
  },
  { id: "D6", why: "controls a safety-critical device (reserved for phase 9)", match: () => false },
]);

/** The first fixed case that refuses this request, or undefined. Pure. */
export function fixedDeny(request) {
  const f = facts(request);
  return DENY_LIST.find((c) => c.match(f));
}
