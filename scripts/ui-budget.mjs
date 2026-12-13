// UI budget check (docs/ui.md, part 1.9 #68): the initial JavaScript is at most 300 KB gzip,
// and the built HTML and CSS load nothing from outside the machine.
// Usage: node scripts/ui-budget.mjs [dist folder]   (default ui/dist; run `npm run ui:build` first)

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

export const BUDGET_BYTES = 300 * 1000;

/** Local paths of the scripts the page loads at start: module entries and module preloads. */
export function initialScripts(html) {
  const out = [];
  for (const tag of html.match(/<(script|link)\b[^>]*>/gi) ?? []) {
    const isEntry = /^<script/i.test(tag) && /type="module"/i.test(tag);
    const isPreload = /^<link/i.test(tag) && /rel="modulepreload"/i.test(tag);
    const ref = /(?:src|href)="([^"]+)"/i.exec(tag)?.[1];
    if ((isEntry || isPreload) && ref !== undefined) out.push(ref);
  }
  return out;
}

/** References to other machines in HTML or CSS: http(s) or protocol-relative URLs in src, href or url(). */
export function externalRefs(text) {
  const found = [];
  const re = /(?:src|href)\s*=\s*["']?\s*((?:https?:)?\/\/[^"'\s>]+)|url\(\s*["']?\s*((?:https?:)?\/\/[^"')\s]+)/gi;
  for (const m of text.matchAll(re)) found.push(m[1] ?? m[2]);
  return found;
}

function main() {
  const dist = path.resolve(process.argv[2] ?? "ui/dist");
  const html = readFileSync(path.join(dist, "index.html"), "utf8");
  let total = 0;
  for (const ref of initialScripts(html)) {
    const bytes = gzipSync(readFileSync(path.join(dist, ref.replace(/^\//, "")))).length;
    console.log(`${ref}: ${(bytes / 1000).toFixed(1)} KB gzip`);
    total += bytes;
  }
  const css = readdirSync(path.join(dist, "assets")).filter((n) => n.endsWith(".css"));
  const external = [html, ...css.map((n) => readFileSync(path.join(dist, "assets", n), "utf8"))].flatMap(externalRefs);
  for (const ref of external) console.log(`::error::external reference in the UI build: ${ref}`);
  console.log(`ui-budget: initial JavaScript ${(total / 1000).toFixed(1)} KB gzip of ${BUDGET_BYTES / 1000} KB`);
  if (total > BUDGET_BYTES) console.log("::error::initial JavaScript is over the budget");
  process.exitCode = total > BUDGET_BYTES || external.length > 0 ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
