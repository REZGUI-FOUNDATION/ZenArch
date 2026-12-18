// Makes docs/VERIFIED.md from docs/verified.json (P6-158) and prints the release-notes table.
// Nothing reads "tried live" without a date and a piece of evidence (a link, or a file of this repository).
// Usage: node scripts/verified.mjs           write docs/VERIFIED.md and print the release table
//        node scripts/verified.mjs --check   exit 1 when the json is not valid or the md is not what it makes (run by npm test)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const JSON_FILE = path.join(ROOT, "docs/verified.json");
const MD_FILE = path.join(ROOT, "docs/VERIFIED.md");
export const STATES = ["built", "tested", "live"];
const LABEL = { built: "built", tested: "tested", live: "tried live" };
const cell = (s) => String(s).replaceAll("|", "\\|");

export function load(read = () => readFileSync(JSON_FILE, "utf8")) {
  return JSON.parse(read());
}

/** The faults of the data, as sentences. Empty when it is sound. `exists` answers for a path inside the repository. */
export function problems(data, exists = (rel) => existsSync(path.join(ROOT, rel))) {
  const out = [];
  const seen = new Set();
  for (const f of data.features ?? []) {
    const at = f.id ?? "(no id)";
    if (typeof f.id !== "string" || f.id === "") out.push("a feature has no id");
    else if (seen.has(f.id)) out.push(`${at}: the id is used twice`);
    seen.add(f.id);
    if (typeof f.name !== "string" || f.name === "") out.push(`${at}: no name`);
    if (!STATES.includes(f.state)) out.push(`${at}: state must be one of ${STATES.join(", ")}`);
    const tests = Array.isArray(f.tests) ? f.tests : [];
    if (f.state !== "built" && tests.length === 0) out.push(`${at}: ${f.state} needs at least one test file`);
    for (const t of tests) if (!exists(`test/${t}`)) out.push(`${at}: test/${t} does not exist`);
    if (f.state === "live") {
      if (typeof f.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(f.date) || Number.isNaN(Date.parse(f.date))) out.push(`${at}: live needs a date as YYYY-MM-DD`);
      const ev = f.evidence;
      if (typeof ev !== "string" || ev === "") out.push(`${at}: live needs evidence (a link or a file)`);
      else if (!/^https:\/\//.test(ev) && !exists(ev)) out.push(`${at}: the evidence file ${ev} does not exist`);
    } else if (f.date !== undefined || f.evidence !== undefined) out.push(`${at}: only a live feature has a date and evidence`);
  }
  return out;
}

const evidenceLink = (ev) => (/^https:\/\//.test(ev) ? `[link](${ev})` : `[${ev}](../${ev})`);

/** Counts by state: [built, tested, live]. */
export function counts(data) {
  return STATES.map((s) => data.features.filter((f) => f.state === s).length);
}

/** The text of docs/VERIFIED.md. Pure. */
export function render(data = load()) {
  const [b, t, l] = counts(data);
  const lines = [
    "# What was really tried",
    "",
    "<!-- Made by scripts/verified.mjs from docs/verified.json. Do not edit by hand: change the json and run `node scripts/verified.mjs`. -->",
    "",
    "Passing tests are not the same as a person using a feature on a real setup. Each feature below has one state:",
    "",
    "- **built**: the code exists; no test names it yet.",
    "- **tested**: automated tests pass (the files are named); nobody has recorded a real try.",
    "- **tried live**: a person tried it on a real setup. It always has a date and a piece of evidence, a link or a file of this repository. Without both it is not marked tried live.",
    "",
    `${data.features.length} features: ${l} tried live, ${t} tested, ${b} built. A part not in this list has not been looked at yet.`,
    "",
    "| Feature | State | Date | Evidence | Tests | Note |",
    "| --- | --- | --- | --- | --- | --- |",
    ...data.features.map((f) => `| ${cell(f.name)} | ${LABEL[f.state]} | ${f.date ?? ""} | ${f.evidence ? evidenceLink(f.evidence) : ""} | ${cell((f.tests ?? []).map((x) => `\`${x}\``).join(", "))} | ${cell(f.note ?? "")} |`),
    "",
    "See also [PRIVACY.md](../PRIVACY.md) (\"Not tried live\") and the [changelog](../CHANGELOG.md). The edit is in `docs/verified.json`; `npm test` fails when this page is not what it makes.",
    "",
  ];
  return lines.join("\n");
}

/** The table for the release notes: one line per feature, with its state. Pure. */
export function releaseTable(data = load()) {
  const [b, t, l] = counts(data);
  return [
    `What was really tried (${l} tried live, ${t} tested, ${b} built; details in docs/VERIFIED.md):`,
    "",
    "| Feature | State | Date |",
    "| --- | --- | --- |",
    ...data.features.map((f) => `| ${cell(f.name)} | ${LABEL[f.state]} | ${f.date ?? ""} |`),
    "",
  ].join("\n");
}

const same = (a, b) => a.replace(/\r\n/g, "\n") === b.replace(/\r\n/g, "\n");

/** The reasons the check fails; empty when the json is sound and the md is what it makes. */
export function stale(readJson = () => readFileSync(JSON_FILE, "utf8"), readMd = () => readFileSync(MD_FILE, "utf8")) {
  let data;
  try {
    data = load(readJson);
  } catch {
    return ["docs/verified.json cannot be read as JSON"];
  }
  const bad = problems(data);
  if (bad.length > 0) return bad;
  try {
    return same(readMd(), render(data)) ? [] : ["docs/VERIFIED.md is not what docs/verified.json makes. Run: node scripts/verified.mjs"];
  } catch {
    return ["docs/VERIFIED.md is missing. Run: node scripts/verified.mjs"];
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (process.argv.includes("--check")) {
    const bad = stale();
    if (bad.length === 0) console.log("verified: ok");
    else {
      for (const b of bad) console.error(b);
      process.exitCode = 1;
    }
  } else {
    const data = load();
    const bad = problems(data);
    if (bad.length > 0) {
      for (const b of bad) console.error(b);
      process.exitCode = 1;
    } else {
      writeFileSync(MD_FILE, render(data));
      console.log(`verified: wrote ${MD_FILE}\n`);
      console.log(releaseTable(data));
    }
  }
}
