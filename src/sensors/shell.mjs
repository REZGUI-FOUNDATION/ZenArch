// Split a shell command into simple commands for the risk classifier (P2-111, design
// docs/design/P2-030-policy-engine.md). Bash and PowerShell. Pure, zero dependencies. It is not a full shell
// parser: whatever it cannot follow (substitutions, here-docs, script blocks, open quotes) marks the result
// `ok: false`, and the classifier then never goes below L2. Inner scripts of `bash -c`, `pwsh -Command`,
// `cmd /c`, `eval` and `$( )` are split too, so their parts are still seen.

const MAX_DEPTH = 4;
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh"]);
const PWSH = new Set(["pwsh", "powershell"]);

/** The command name as the table looks it up: no folder, no `.exe`, lower case. */
export const commandName = (word) => String(word ?? "").replace(/^.*[\\/]/, "").replace(/\.exe$/i, "").toLowerCase();

/**
 * `{ commands: [{ words, redirects }], ok }` for one command line. `redirects` holds the files written by `>`,
 * `>>` and the like. `dialect` is "bash" or "powershell".
 */
export function splitShell(text, dialect = "bash", depth = 0) {
  const out = { commands: [], ok: depth <= MAX_DEPTH };
  if (!out.ok) return out;
  const ps = dialect === "powershell";
  const s = String(text);
  let words = [];
  let redirects = [];
  let word = null;
  let target = false;
  const inner = [];
  const add = (str) => (word = (word ?? "") + str);
  const endWord = () => {
    if (word === null) return;
    if (target) redirects.push(word);
    else words.push(word);
    word = null;
    target = false;
  };
  const endCommand = () => {
    endWord();
    if (target) out.ok = false;
    target = false;
    while (words[0] === "{" || words[0] === "}" || (ps && words[0] === "&")) words.shift();
    if (words.length || redirects.length) out.commands.push({ words, redirects });
    words = [];
    redirects = [];
  };
  // The end of a `$( )` that starts at `open` (the parenthesis), quotes respected; -1 when it never closes.
  const closeParen = (open) => {
    let level = 0;
    for (let j = open; j < s.length; j++) {
      const c = s[j];
      if (c === "'" || c === '"') {
        const k = s.indexOf(c, j + 1);
        if (k < 0) return -1;
        j = k;
      } else if (c === "(") level++;
      else if (c === ")" && --level === 0) return j;
    }
    return -1;
  };
  const substitution = (i) => {
    out.ok = false;
    const end = closeParen(i + 1);
    if (end < 0) return s.length;
    inner.push([s.slice(i + 2, end), dialect]);
    add("$(...)");
    return end;
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const next = s[i + 1];
    if (c === "'") {
      const j = s.indexOf("'", i + 1);
      if (j < 0) {
        out.ok = false;
        add(s.slice(i + 1));
        break;
      }
      add(s.slice(i + 1, j));
      i = j;
    } else if (c === '"') {
      let j = i + 1;
      for (; j < s.length && s[j] !== '"'; j++) {
        if ((!ps && s[j] === "\\") || (ps && s[j] === "`")) add(s[++j] ?? "");
        else if (s[j] === "$" && s[j + 1] === "(") j = substitution(j);
        else if (!ps && s[j] === "`") {
          out.ok = false;
          add(s[j]);
        } else add(s[j]);
      }
      if (j >= s.length) out.ok = false;
      if (word === null) word = "";
      i = j;
    } else if ((!ps && c === "\\") || (ps && c === "`")) {
      if (next === "\n") i++;
      else add(s[++i] ?? "");
    } else if (c === "$" && next === "(") i = substitution(i);
    else if (!ps && c === "$" && (next === "'" || next === '"')) out.ok = false;
    else if (!ps && c === "`") {
      out.ok = false;
      const j = s.indexOf("`", i + 1);
      if (j > 0) inner.push([s.slice(i + 1, j), dialect]);
      add("`...`");
      i = j < 0 ? s.length : j;
    } else if (c === "#" && word === null) {
      const j = s.indexOf("\n", i);
      i = j < 0 ? s.length : j - 1;
    } else if (c === " " || c === "\t" || c === "\r") endWord();
    else if (c === "\n" || c === ";" || c === "|" || (c === "&" && !(ps && word === null && next !== "&"))) {
      if (c === "&" && next === ">") {
        endWord();
        target = true;
        i += next === ">" && s[i + 2] === ">" ? 2 : 1;
        continue;
      }
      if (c === "|" && next === "|") i++;
      if (c === "&" && next === "&") i++;
      if (c === "|" && next === "&") i++;
      endCommand();
    } else if (ps && c === "&" && word === null) words.push("&");
    else if (c === ">" || c === "<") {
      if (next === "(") {
        i = substitution(i);
        continue;
      }
      if (word !== null && /^(\d|\*)$/.test(word)) word = null;
      endWord();
      if (c === "<" && next === "<") {
        out.ok = false;
        i += s[i + 2] === "<" ? 2 : 1;
        continue;
      }
      if (c === ">" && (next === ">" || next === "|")) i++;
      if (s[i + 1] === "&" && /\d|-/.test(s[i + 2] ?? "")) {
        i += 2;
        continue;
      }
      if (c === ">" && s[i + 1] === "&") i++; // `>& file` writes stdout and stderr to the file (#782)
      target = c === ">";
      if (c === "<") target = false;
    } else if (c === "(" || c === ")" || (ps && (c === "{" || c === "}"))) {
      out.ok = false;
      endCommand();
    } else add(c);
  }
  endCommand();
  for (const command of out.commands) {
    const script = innerScript(command.words);
    if (script === null) out.ok = false;
    else if (script) inner.push(script);
  }
  for (const [script, d] of inner) {
    const sub = splitShell(script, d, depth + 1);
    out.commands.push(...sub.commands);
    out.ok &&= sub.ok;
  }
  return out;
}

// The script of `bash -c "..."`, `pwsh -Command ...`, `cmd /c ...` or `eval ...`, with its dialect (#781).
// `null` when a wrapper runs a script this cannot read (missing, encoded, positional): the caller fails closed.
function innerScript(words) {
  const w = stripWrappers(words);
  const name = commandName(w[0]);
  if (SHELLS.has(name)) {
    // `-c` alone or in a cluster (`-lc`, `-ec`, `-xc`); options before it and up to the script are skipped.
    const flag = w.findIndex((x, n) => n > 0 && /^-[A-Za-z]*c[A-Za-z]*$/.test(x));
    if (flag < 0) return undefined;
    let n = flag + 1;
    while (n < w.length && /^[-+]/.test(w[n]) && w[n] !== "--") n += /^[-+][oO]$/.test(w[n]) ? 2 : 1;
    if (w[n] === "--") n++;
    return w[n] === undefined ? null : [w[n], "bash"];
  }
  if (PWSH.has(name)) {
    const opt = (x) => (/^(--?|\/)[A-Za-z]+$/.test(x) ? x.replace(/^(--?|\/)/, "").toLowerCase() : "");
    // PowerShell takes any unambiguous start of a parameter name: `-c`, `-Com`, `-Command`.
    const flag = w.findIndex((x, n) => n > 0 && opt(x) !== "" && "command".startsWith(opt(x)));
    if (flag > 0) return w.length > flag + 1 ? [w.slice(flag + 1).join(" "), "powershell"] : null;
    if (w.some((x, n) => n > 0 && (opt(x) === "ec" || (opt(x) !== "" && "encodedcommand".startsWith(opt(x)))))) return null;
    if (w.some((x, n) => n > 0 && opt(x) !== "" && "file".startsWith(opt(x)))) return undefined;
    return w.slice(1).some((x) => !/^[-/]/.test(x)) ? null : undefined;
  }
  if (name === "cmd") {
    const flag = w.findIndex((x, n) => n > 0 && /^\/[ckr]$/i.test(x));
    if (flag < 0) return undefined;
    // cmd hands the rest of its line on as it is, so words that held spaces keep their quotes.
    const rest = w.slice(flag + 1).map((x) => (/\s/.test(x) ? `'${x.replace(/'/g, "''")}'` : x));
    return rest.length ? [rest.join(" "), "powershell"] : null;
  }
  if (name === "eval" && w.length > 1) return [w.slice(1).join(" "), "bash"];
  return undefined;
}

// Options of the wrappers below that take a value.
const WRAPPERS = {
  sudo: ["-u", "-g", "-h", "-p", "-C", "-D", "-r", "-t", "-U"],
  doas: ["-u", "-C"],
  env: ["-u", "-C", "-S"],
  nohup: [],
  time: [],
  nice: ["-n"],
  command: [],
  builtin: [],
  exec: [],
  timeout: ["-s", "-k"],
  xargs: ["-I", "-n", "-P", "-d", "-L", "-s", "-E", "-a"],
};

/** The words after `sudo`, `env`, `nohup`, `xargs`, variable assignments and the like. Pure. */
export function stripWrappers(words) {
  let w = [...words];
  for (let guard = 0; guard < 10 && w.length; guard++) {
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0])) {
      w.shift();
      continue;
    }
    const name = commandName(w[0]);
    const takes = WRAPPERS[name];
    if (!takes) break;
    w.shift();
    while (w.length && (w[0].startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0]))) {
      const opt = w.shift();
      if (takes.includes(opt)) w.shift();
    }
    if (name === "timeout" && w.length) w.shift();
  }
  return w;
}
