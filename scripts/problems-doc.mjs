// Makes docs/problems.md from the table of problem codes (P6-143): src/core/problems-table.ts is the only source.
// Usage: node scripts/problems-doc.mjs           write docs/problems.md
//        node scripts/problems-doc.mjs --check   exit 1 when the file is not what the table makes (run by npm test)
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { ROWS } from "../src/core/problems-table.ts";

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../docs/problems.md");
export const BUTTON = {
  none: "none",
  retry: "Try again",
  "open-health": "Open the Health page",
  repair: "Repair",
  restart: "Restart ZenArch",
  "open-settings": "Open Settings",
  connect: "Connect",
  "open-link-help": "Help to connect",
};
const LEVEL = { broken: "broken", weak: "weak", info: "info" };
const cell = (s) => s.replaceAll("|", "\\|");

/** The text of docs/problems.md, made from the table. Pure. */
export function render(rows = ROWS) {
  const lines = [
    "# Problem codes",
    "",
    "<!-- Made by scripts/problems-doc.mjs from src/core/problems-table.ts. Do not edit by hand: change the table and run `node scripts/problems-doc.mjs`. -->",
    "",
    "Every fault of ZenArch has a code like `ZEN-CHAT-03`, one plain sentence, what ZenArch does about it, and one button. The same code is on the page, in the terminal, in the server log and here. Give the code (and the `ref` of a failed page, when there is one) to whoever helps you. A code is never reused.",
    "",
    "- **Level.** `broken`: a part does not work. `weak`: it works less well, or one action failed. `info`: nothing is wrong now; it tells you what happened.",
    "- **What ZenArch does.** What it did by itself, or what it needs from you.",
    "- **Button.** The one action the page offers.",
    "",
    "In a terminal, a command that fails ends with its code and what to type next. The assistant can read the open problems with the tool `zenarch_open_problems`. See also [self-repair.md](self-repair.md) and [PRIVACY.md](../PRIVACY.md) for what is kept (codes, counts and times only).",
    "",
    "| Code | Level | What ZenArch says | What ZenArch does, or needs | Button |",
    "| --- | --- | --- | --- | --- |",
    ...rows.map(([code, level, action, en, , doing]) => `| \`${code}\` | ${LEVEL[level]} | ${cell(en)} | ${cell(doing)} | ${BUTTON[action]} |`),
    "",
  ];
  return lines.join("\n");
}

const same = (a, b) => a.replace(/\r\n/g, "\n") === b.replace(/\r\n/g, "\n");

/** True when docs/problems.md is what the table makes. */
export function isCurrent(read = () => readFileSync(FILE, "utf8")) {
  try {
    return same(read(), render());
  } catch {
    return false;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (process.argv.includes("--check")) {
    if (isCurrent()) console.log("problems-doc: ok");
    else {
      console.error("docs/problems.md is not what the table of problem codes makes. Run: node scripts/problems-doc.mjs");
      process.exitCode = 1;
    }
  } else {
    writeFileSync(FILE, render());
    console.log(`problems-doc: wrote ${FILE}`);
  }
}
