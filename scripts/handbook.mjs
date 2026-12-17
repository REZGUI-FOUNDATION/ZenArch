// Makes the generated pages of the assistant's handbook (P6-147) from the code: the command table, the table of
// problem codes, the assistant's tools and the settings the code reads. The hand-written pages live beside them.
// Usage: node scripts/handbook.mjs           write the generated pages in assets/assistant/handbook/
//        node scripts/handbook.mjs --check   exit 1 when a page is not what the code makes (run by npm test)
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { usage } from "../src/cli/main.ts";
import { ROWS } from "../src/core/problems-table.ts";
import { ACTIONS, assistantTools } from "../src/server/assistant-toolset.ts";
import { BUTTON } from "./problems-doc.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "assets", "assistant", "handbook");
const MARK = (what) => `<!-- Made by scripts/handbook.mjs from ${what}. Do not edit by hand: change the code and run \`node scripts/handbook.mjs\`. -->`;
const one = (s) => s.replace(/\s+/g, " ").trim();

/** Commands, from the table behind `zenarch help`. */
function commands() {
  const rows = usage().split("\n").filter((l) => /^ {2}[a-z]+ {2,}\S/.test(l)).map((l) => /^ {2}([a-z]+) +(.*)$/.exec(l)).filter(Boolean);
  const head = usage().split("\n").find((l) => l.startsWith("With no command")) ?? "";
  return [
    "# The zenarch commands (الأوامر)", MARK("src/cli/main.ts"), "",
    `Type these in a terminal. ${head} Options: \`-v\` or \`--version\` prints the version, \`-h\` or \`--help\` shows the list.`, "",
    ...rows.flatMap(([, name, text]) => [`## zenarch ${name}`, `${text}. Type \`zenarch ${name}\`.`, ""]),
  ].join("\n");
}

/** Problem codes, from the table. */
function problems() {
  return [
    "# Problem codes (رموز الأخطاء)", MARK("src/core/problems-table.ts"), "",
    "Every fault has a code like ZEN-CHAT-02, one plain sentence, what ZenArch does and one button. Give the code to whoever helps. The open ones are read with the tool zenarch_open_problems.", "",
    ...ROWS.flatMap(([code, level, action, en, ar, doingEn, doingAr]) => [`## ${code}: ${en}`, `Level: ${level}. Arabic: ${ar}`, `What ZenArch does: ${doingEn}`, `بالعربية: ${doingAr}`, `Button: ${BUTTON[action]}.`, ""]),
  ].join("\n");
}

/** The tools of the assistant, from the toolset. */
function tools() {
  const list = assistantTools(path.join(tmpdir(), "zenarch-handbook-none"), "0", () => undefined, undefined);
  return [
    "# The assistant's tools (أدوات المساعد)", MARK("src/server/assistant-toolset.ts"), "",
    "These are the tools the assistant may call. All only read, except zenarch_suggest, which shows one button that the person presses.", "",
    ...list.flatMap((t) => {
      const f = t.spec.function;
      const props = Object.keys(f.parameters.properties ?? {});
      const extra = f.name === "zenarch_suggest" ? [`Buttons it may offer: ${ACTIONS.join(", ")}.`] : [];
      return [`## ${f.name}`, one(f.description), props.length === 0 ? "It takes no arguments." : `Arguments: ${props.join(", ")}.`, ...extra, ""];
    }),
  ].join("\n");
}

/** Settings and files, found in the code: control documents, files of the data home, environment variables. */
function config() {
  const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(path.join(dir, d.name)) : /\.(ts|mjs)$/.test(d.name) ? [path.join(dir, d.name)] : []));
  const src = files(path.join(ROOT, "src")).map((f) => [path.relative(ROOT, f).replaceAll("\\", "/"), readFileSync(f, "utf8")]);
  const docs = new Map(), named = new Map(), env = new Map();
  for (const [file, text] of src) {
    for (const m of text.matchAll(/export const [A-Z_]+_DOC = "([a-z0-9-]+)"/g)) docs.set(m[1], file);
    for (const m of text.matchAll(/const [A-Z_]*FILE = "([A-Za-z0-9-]+\.(?:json|key))"/g)) named.set(m[1], file);
    for (const m of text.matchAll(/ZENARCH_[A-Z_]+/g)) env.set(m[0], [...(env.get(m[0]) ?? new Set()), file].filter((x, i, a) => a.indexOf(x) === i));
  }
  const sorted = (m) => [...m.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return [
    "# Settings and files the code reads (الإعدادات والملفات)", MARK("src/"), "",
    "ZenArch keeps its data in one folder, the data home: `~/.zenarch`, or the folder in ZENARCH_HOME. Each list is found in the code. What a setting means is on the page of its cockpit card (see the settings page).", "",
    "## Control documents", "Each is a JSON file in `control/` inside the data home. The name, then the source file that defines it.",
    ...sorted(docs).map(([n, f]) => `- control/${n}.json (${f})`), "",
    "## Files of the data home", "A file with `.key` holds a secret. It is never shown on a page, in a log or to the assistant.",
    ...sorted(named).map(([n, f]) => `- ${n} (${f})`), "",
    "## Environment variables", "These are read by the code. A person rarely needs them.",
    ...sorted(env).map(([n, f]) => `- ${n} (${f.join(", ")})`), "",
  ].join("\n");
}

export const PAGES = () => ({ "commands.md": commands(), "problems.md": problems(), "assistant-tools.md": tools(), "config.md": config() });
const same = (a, b) => a.replace(/\r\n/g, "\n") === b.replace(/\r\n/g, "\n");

/** The names of the generated pages that are not what the code makes. */
export function stale(read = (n) => readFileSync(path.join(DIR, n), "utf8")) {
  return Object.entries(PAGES()).filter(([name, text]) => {
    try {
      return !same(read(name), text);
    } catch { // silent: a missing or unreadable page counts as stale, which the check reports
      return true;
    }
  }).map(([name]) => name);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (process.argv.includes("--check")) {
    const bad = stale();
    if (bad.length === 0) console.log("handbook: ok");
    else {
      console.error(`The handbook pages ${bad.join(", ")} are not what the code makes. Run: node scripts/handbook.mjs`);
      process.exitCode = 1;
    }
  } else {
    for (const [name, text] of Object.entries(PAGES())) writeFileSync(path.join(DIR, name), text);
    console.log(`handbook: wrote the generated pages in ${DIR}`);
  }
}
