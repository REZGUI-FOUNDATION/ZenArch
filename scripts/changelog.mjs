#!/usr/bin/env node
// Changelog fragments for ZenArch. No dependencies; Node.js 20 or later.
//   node scripts/changelog.mjs check                          validate changelog.d/ fragments
//   node scripts/changelog.mjs build --version X.Y.Z [--write]  gather fragments into CHANGELOG.md (dry run by default)
//   node scripts/changelog.mjs stats [--since <tag>]          "Release by the numbers" and contributors, from git
import { readdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, "changelog.d");
const CHANGELOG = join(ROOT, "CHANGELOG.md");
const TYPES = [
  ["added", "Added"],
  ["changed", "Changed"],
  ["fixed", "Fixed"],
  ["removed", "Removed"],
  ["security", "Security"],
];
const NAME = /^(?:(\d+)-)?[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const CREDIT = /\(thanks @[A-Za-z0-9-]+(?:, @[A-Za-z0-9-]+)*\)$/;

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function readFragments() {
  const fragments = [];
  const errors = [];
  for (const entry of readdirSync(DIR, { withFileTypes: true })) {
    if (entry.isFile() && entry.name !== "README.md") errors.push(`${entry.name}: fragments go in a type folder (${TYPES.map((t) => t[0]).join(", ")})`);
    if (entry.isDirectory() && !TYPES.some((t) => t[0] === entry.name)) errors.push(`${entry.name}/: unknown type folder`);
  }
  for (const [type] of TYPES) {
    const folder = join(DIR, type);
    if (!existsSync(folder)) continue;
    for (const file of readdirSync(folder).sort()) {
      if (file === ".gitkeep") continue;
      const where = `changelog.d/${type}/${file}`;
      const match = NAME.exec(file);
      if (!match) { errors.push(`${where}: name must be <pr-number>-<slug>.md or <slug>.md (lowercase, digits, hyphens)`); continue; }
      const lines = readFileSync(join(folder, file), "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length !== 1) { errors.push(`${where}: must contain exactly one non-empty line`); continue; }
      let text = lines[0].replace(/^[-*]\s+/, "");
      if (!CREDIT.test(text)) errors.push(`${where}: must end with the credit, for example "(thanks @github-name)"`);
      if (match[1]) text = text.replace(/\(thanks /, `(#${match[1]}, thanks `);
      fragments.push({ type, file: join(folder, file), text });
    }
  }
  return { fragments, errors };
}

function check() {
  const { fragments, errors } = readFragments();
  if (errors.length) {
    console.error(errors.map((e) => `error: ${e}`).join("\n"));
    process.exit(1);
  }
  console.log(`ok: ${fragments.length} fragment(s)`);
}

function build() {
  const version = arg("--version");
  if (!version || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?$/.test(version)) {
    console.error("error: --version X.Y.Z is required");
    process.exit(1);
  }
  const { fragments, errors } = readFragments();
  if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
  if (!fragments.length) { console.error("error: no fragments to release"); process.exit(1); }
  const date = new Date().toISOString().slice(0, 10);
  let section = `## [${version}] - ${date}\n`;
  for (const [type, title] of TYPES) {
    const items = fragments.filter((f) => f.type === type);
    if (items.length) section += `\n### ${title}\n${items.map((f) => `- ${f.text}`).join("\n")}\n`;
  }
  if (!process.argv.includes("--write")) {
    console.log(`Dry run. This section would be added to CHANGELOG.md (use --write to apply):\n\n${section}`);
    return;
  }
  const text = readFileSync(CHANGELOG, "utf8").replace(/\r\n/g, "\n"); // a CRLF checkout (Windows autocrlf) must still find the headings
  const start = text.indexOf("## [Unreleased]");
  if (start < 0) { console.error("error: CHANGELOG.md has no '## [Unreleased]' heading"); process.exit(1); }
  const next = text.indexOf("\n## [", start + 1);
  const at = next < 0 ? text.length : next + 1;
  if (next >= 0 && text.startsWith(`## [${version}] - `, at)) {
    // The newest section is already this version (built, not yet tagged): fold the late fragments into it.
    const end = text.indexOf("\n## [", at + 1);
    const stop = end < 0 ? text.length : end + 1;
    writeFileSync(CHANGELOG, text.slice(0, at) + foldInto(text.slice(at, stop), fragments) + text.slice(stop));
    for (const f of fragments) rmSync(f.file);
    console.log(`CHANGELOG.md: added ${fragments.length} entr${fragments.length === 1 ? "y" : "ies"} to the existing ${version} section; fragments deleted.`);
    return;
  }
  const before = text.slice(0, at).replace(/\s*$/, "\n\n");
  writeFileSync(CHANGELOG, before + section + (next < 0 ? "" : "\n" + text.slice(at)));
  for (const f of fragments) rmSync(f.file);
  console.log(`CHANGELOG.md: added ${version} with ${fragments.length} entr${fragments.length === 1 ? "y" : "ies"}; fragments deleted.`);
}

/** Add fragment lines to an existing version section, under the right "### Type" heading (created if missing). */
function foldInto(section, fragments) {
  let out = section.replace(/\s*$/, "\n");
  for (const [type, title] of TYPES) {
    const items = fragments.filter((f) => f.type === type).map((f) => `- ${f.text}`);
    if (!items.length) continue;
    const head = `\n### ${title}\n`;
    const h = out.indexOf(head);
    if (h < 0) { out += `${head}${items.join("\n")}\n`; continue; }
    const after = out.indexOf("\n### ", h + head.length);
    const cut = after < 0 ? out.length : after + 1;
    out = out.slice(0, cut).replace(/\s*$/, "\n") + items.join("\n") + "\n" + (after < 0 ? "" : "\n" + out.slice(cut));
  }
  return out + "\n";
}

function git(args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
}

function stats() {
  const since = arg("--since");
  const range = since ? [`${since}..HEAD`] : ["HEAD"];
  const commits = Number(git(["rev-list", "--count", "--no-merges", ...range]));
  // shortlog applies .mailmap, so one person with several emails counts once.
  const people = git(["shortlog", "-sne", "--no-merges", ...range])
    .split("\n").filter(Boolean)
    .map((line) => { const m = /^\s*(\d+)\s+(.+?)\s+<[^>]*>$/.exec(line); return m && { n: Number(m[1]), name: m[2] }; })
    .filter((p) => p && !/\[bot\]$/i.test(p.name));
  const { fragments } = readFragments();
  const prs = new Set(fragments.map((f) => /\(#(\d+),/.exec(f.text)?.[1]).filter(Boolean));
  const byType = TYPES.map(([type, title]) => `${title}: ${fragments.filter((f) => f.type === type).length}`).join(", ");
  console.log(`## Release by the numbers${since ? ` (since ${since})` : ""}\n`);
  console.log("| Measure | Value |\n|---|---|");
  console.log(`| Commits (no merges) | ${commits} |`);
  console.log(`| Contributors (bots excluded, .mailmap applied) | ${people.length} |`);
  console.log(`| Pull requests with a changelog entry | ${prs.size} |`);
  console.log(`| Changelog entries | ${fragments.length} (${byType}) |`);
  console.log("\n## Contributors\n\n| Contributor | Commits |\n|---|---|");
  for (const p of people) console.log(`| ${p.name} | ${p.n} |`);
}

const command = process.argv[2];
if (command === "check") check();
else if (command === "build") build();
else if (command === "stats") stats();
else {
  console.error("usage: node scripts/changelog.mjs check | build --version X.Y.Z [--write] | stats [--since <tag>]");
  process.exit(1);
}
