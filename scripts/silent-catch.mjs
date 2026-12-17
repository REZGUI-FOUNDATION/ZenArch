// The check that refuses a silent catch (P6-143, docs/design/P6-139-nothing-silent.md part 1).
// A catch that drops its error hides a fault: a person sees a part stop and ZenArch says nothing. This finds, in src/
// and ui/src/, each catch that
//   - has an empty block, or only comments;
//   - is a promise `.catch(() => undefined)`, `.catch(() => {})` or the same with `void 0` or `null`;
//   - has a block that does not use the error AND does not report (a call such as reportProblem, report, log, console,
//     io.err, say, reply, fail, a set...Error), AND does not throw, AND does not return a value, AND does not store a
//     value (an assignment, such as `ok = false`).
// A line `// silent: <reason>` inside the block, or on the line just above the catch, says why it is right to drop the error.
// Usage: node scripts/silent-catch.mjs            (exit 1 when a silent catch has no reason)
//        node scripts/silent-catch.mjs --list     (print every silent catch, also those with a reason)
//        node scripts/silent-catch.mjs --ui-counts (print the ui allow-list as it is now)
//
// What it cannot see (a text scan, not a parser; the TypeScript of this repository has no script API):
//   - a block that "handles" the error only by a call whose name is not in the list, or by returning a value that the
//     caller then drops. It trusts a return value, an assignment, a throw and the use of the error;
//   - a catch written in generated code or in a template string; a regular expression with a quote in it that the
//     masking takes for a string; a `try` whose error goes to a handler far away;
//   - a promise left with no `.catch` at all (the server's `unhandledRejection` handler records that one, P6-140);
//   - whether the reason written after `silent:` is true. A person reads it in the review.
// The ui allow-list (scripts/silent-catch-ui.json) holds a count for each file of ui/src. It may only shrink: a file with
// more silent catches than its count fails, and so does one with fewer, until the number is lowered.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TRIGGER = "silent:";
/** A call that reports, shows or records the fault. */
const SPEAKS = /\b(?:reportProblem|clearProblem|report|record\w*|audit\w*|append\w*|console\s*\.\s*\w+|io\s*\.\s*(?:err|out)|say|fail|reply|send\w*|write\w*|log\w*|warn\w*|notify\w*|emit|signal|onFault|tell|show\w*|toast\w*|alert|set\w*(?:Error|Err|Fail|Failed|Notice|Message|Msg|Status|Problem|Result)\w*|onError|onFail\w*|reject|resolve)\s*\(/;
const RETURNS_VALUE = /\breturn\s+(?!undefined\b|void\s+0\b|[;}])\S/;
const THROWS = /\bthrow\b/;
/** `x = value` that is not undefined: the failure is stored where the caller can see it. */
const STORES = /(?:^|[;{\s])[\w$.[\]]+\s*(?:\|\||&&|\?\?)?=\s*(?!=|undefined\b|void\s+0\b)\S|(?:\+\+|--)[\w$.]+|[\w$.\]]+(?:\+\+|--)/;
const QUIET_PROMISE = /^\s*(?:async\s*)?(?:\(\s*[\w$]*\s*\)|[\w$]+)\s*=>\s*(?:undefined|void\s+0|null|\{\s*\})\s*$/;

/** The text with comments, strings and regular expressions blanked (same length, newlines kept), so braces can be matched. */
export function mask(text) {
  const out = text.split("");
  const blank = (from, to) => {
    for (let k = from; k < to; k++) if (out[k] !== "\n") out[k] = " ";
  };
  let i = 0;
  const n = text.length;
  let last = ""; // the last significant character, to tell a regular expression from a division
  const template = (start) => {
    // A template literal: its text is blanked, the code of each ${ } stays (masked in its turn).
    let j = start + 1;
    let textFrom = start + 1;
    while (j < n && text[j] !== "`") {
      if (text[j] === "\\") j += 2;
      else if (text[j] === "$" && text[j + 1] === "{") {
        blank(textFrom, j + 2);
        const from = j + 2;
        let depth = 1;
        j += 2;
        while (j < n && depth > 0) {
          if (text[j] === "{") depth++;
          else if (text[j] === "}") depth--;
          j++;
        }
        const inner = mask(text.slice(from, Math.max(from, j - 1)));
        for (let k = 0; k < inner.length; k++) out[from + k] = inner[k];
        textFrom = j - 1;
      } else j++;
    }
    blank(textFrom, Math.min(j, n));
    return Math.min(j + 1, n);
  };
  while (i < n) {
    const c = text[i];
    const d = text[i + 1];
    if (c === "/" && d === "/") {
      let j = i;
      while (j < n && text[j] !== "\n") j++;
      blank(i, j);
      i = j;
    } else if (c === "/" && d === "*") {
      const j = text.indexOf("*/", i + 2);
      const end = j < 0 ? n : j + 2;
      blank(i, end);
      i = end;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && text[j] !== c && text[j] !== "\n") j += text[j] === "\\" ? 2 : 1;
      if (text[j] === c) blank(i + 1, j); // a quote with no end on its line is text (JSX), not a string
      i = text[j] === c ? j + 1 : i + 1;
      last = c;
    } else if (c === "`") {
      i = template(i);
      last = "`";
    } else if (c === "/" && (last === "" || "(,=:[!&|?{};".includes(last) || /\b(?:return|typeof)$/.test(out.slice(Math.max(0, i - 8), i).join("").trimEnd()))) {
      let j = i + 1;
      let cls = false;
      while (j < n && text[j] !== "\n" && (cls || text[j] !== "/")) {
        if (text[j] === "\\") j++;
        else if (text[j] === "[") cls = true;
        else if (text[j] === "]") cls = false;
        j++;
      }
      if (text[j] === "/") {
        blank(i + 1, j);
        i = j + 1;
        last = "/";
      } else i++;
    } else {
      if (!/\s/.test(c)) last = c;
      i++;
    }
  }
  return out.join("");
}

/** The index of the character that closes the bracket at `open`, in masked text; -1 when it does not close. */
function closing(code, open) {
  const pair = { "{": "}", "(": ")" }[code[open]];
  let depth = 0;
  for (let k = open; k < code.length; k++) {
    if (code[k] === code[open]) depth++;
    else if (code[k] === pair && --depth === 0) return k;
  }
  return -1;
}

const lineOf = (text, at) => text.slice(0, at).split("\n").length;

/**
 * Every silent catch of one file: { line, why, reasoned }. `reasoned` is true when a `// silent: <reason>` comment is in
 * the block or on the line just above it. Pure.
 */
export function scan(text) {
  const code = mask(text);
  const lines = text.split(/\r?\n/);
  const found = [];
  const reasonIn = (fromLine, toLine) => {
    for (let l = Math.max(1, fromLine); l <= Math.min(lines.length, toLine); l++) {
      const m = /\/\/\s*silent:\s*(\S.*)$/.exec(lines[l - 1]);
      if (m !== null) return true;
    }
    return false;
  };
  for (const m of code.matchAll(/\bcatch\b\s*(?:\(\s*([A-Za-z_$][\w$]*)[^)]*\))?\s*\{/g)) {
    const open = m.index + m[0].length - 1;
    const close = closing(code, open);
    if (close < 0) continue;
    const body = code.slice(open + 1, close);
    const name = m[1];
    let why;
    if (body.trim() === "") why = "empty block";
    else if (name !== undefined && new RegExp(`(?<![\\w$.])${name.replace(/[\\^$.*+?()[\]{}|]/g, "\\name.replace(/\$/g, "\\$")")}(?![\\w$])`).test(body)) why = undefined;
    else if (SPEAKS.test(body) || THROWS.test(body) || RETURNS_VALUE.test(body) || STORES.test(body)) why = undefined;
    else why = "the error is dropped";
    if (why === undefined) continue;
    const from = lineOf(text, m.index);
    found.push({ line: from, why, reasoned: reasonIn(from - 1, lineOf(text, close)) });
  }
  for (const m of code.matchAll(/\.catch\s*\(/g)) {
    const open = m.index + m[0].length - 1;
    const close = closing(code, open);
    if (close < 0) continue;
    if (!QUIET_PROMISE.test(code.slice(open + 1, close))) continue;
    const from = lineOf(text, m.index);
    found.push({ line: from, why: "a promise catch that does nothing", reasoned: reasonIn(from - 1, lineOf(text, close)) });
  }
  return found.sort((a, b) => a.line - b.line);
}

const files = () =>
  execFileSync("git", ["ls-files", "src", "ui/src"], { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.(?:ts|tsx|mjs|mts|js)$/.test(f) && !/\.d\.m?ts$/.test(f));

/** { file: [finding] } for every file with a silent catch. */
export function scanAll(read = (f) => readFileSync(path.join(ROOT, f), "utf8"), list = files()) {
  const out = {};
  for (const f of list) {
    const hits = scan(read(f));
    if (hits.length > 0) out[f] = hits;
  }
  return out;
}

/** The problems with the result: a src file with a catch that has no reason, a ui file over or under its count. Pure. */
export function judge(all, allow) {
  const bad = [];
  for (const [file, hits] of Object.entries(all)) {
    const open = hits.filter((h) => !h.reasoned);
    if (file.startsWith("ui/src/")) {
      const allowed = allow[file] ?? 0;
      if (open.length > allowed) bad.push(`${file}: ${open.length} silent catch(es) without a reason, the allow-list has ${allowed}. Show the error, or write // silent: <reason> (lines ${open.map((h) => h.line).join(", ")})`);
      else if (open.length < allowed) bad.push(`${file}: only ${open.length} left, the allow-list says ${allowed}. Lower the number in scripts/silent-catch-ui.json`);
    } else for (const h of open) bad.push(`${file}:${h.line}: silent catch (${h.why}). Report a code (reportProblem), or write // silent: <reason>`);
  }
  for (const [file, n] of Object.entries(allow)) if (all[file] === undefined && n > 0) bad.push(`${file}: no silent catch left, the allow-list says ${n}. Remove it from scripts/silent-catch-ui.json`);
  return bad;
}

function main(argv) {
  const all = scanAll();
  if (argv.includes("--list")) {
    for (const [file, hits] of Object.entries(all)) for (const h of hits) console.log(`${file}:${h.line}: ${h.why}${h.reasoned ? " (has a reason)" : ""}`);
    return 0;
  }
  if (argv.includes("--ui-counts")) {
    const counts = {};
    for (const [file, hits] of Object.entries(all)) if (file.startsWith("ui/src/") && hits.some((h) => !h.reasoned)) counts[file] = hits.filter((h) => !h.reasoned).length;
    console.log(JSON.stringify(counts, null, 2));
    return 0;
  }
  const allow = JSON.parse(readFileSync(path.join(ROOT, "scripts/silent-catch-ui.json"), "utf8"));
  const bad = judge(all, allow);
  for (const b of bad) console.error(b);
  console.log(bad.length === 0 ? "silent-catch: ok" : `silent-catch: ${bad.length} problem(s)`);
  return bad.length === 0 ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exitCode = main(process.argv.slice(2));
