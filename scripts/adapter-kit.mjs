// The adapter kit (P6-154; design docs/design/P6-150-honest-status.md section 5). Runs each shipped adapter on its
// fixtures and says how far it is proved: finds sessions, reads events, survives a cut, a repeated and a late
// event, maps states, never leaks a secret, keeps a decision as a decision. A check with no fixture says so,
// and an adapter with a check that fails or has no fixture stays "experimental". "compatible" is every check
// passing. "verified" also needs a dated live check in docs/verified.json (state live, id adapter-<name>).
// Usage: node scripts/adapter-kit.mjs           print each adapter, each check and the level it may claim
//        node scripts/adapter-kit.mjs --check   exit 1 when a manifest claims more than the kit shows, or less (run by npm test)
//        node scripts/adapter-kit.mjs --json    the same result as JSON
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { SHIPPED_MANIFESTS } from "../src/adapters/manifests.ts";
import { parseManifest } from "../src/core/manifest.ts";
import { claudeCode } from "./adapter-kit/claude-code.ts";
import { probeIsSecret } from "./adapter-kit/common.ts";
import { openclaw } from "./adapter-kit/openclaw.ts";
import { paperclip } from "./adapter-kit/paperclip.ts";
import { restBridge } from "./adapter-kit/rest-bridge.ts";
import { telegram } from "./adapter-kit/telegram.ts";

/** The shipped adapters: the kit case and the manifest the plugin declares. */
export const SHIPPED = [
  { id: "claude-code", kit: claudeCode, manifest: SHIPPED_MANIFESTS["claude-code"] },
  { id: "paperclip", kit: paperclip, manifest: SHIPPED_MANIFESTS.paperclip },
  { id: "openclaw", kit: openclaw, manifest: SHIPPED_MANIFESTS.openclaw },
  { id: "rest-bridge", kit: restBridge, manifest: SHIPPED_MANIFESTS["rest-bridge"] },
  { id: "telegram", kit: telegram, manifest: SHIPPED_MANIFESTS.telegram },
];

/** The level the checks allow: compatible when every check passed, else experimental. Pure. */
export function allowedLevel(checks) {
  return checks.length > 0 && checks.every((c) => c.status === "pass") ? "compatible" : "experimental";
}

/** Run the kit on every shipped adapter. */
export async function runKit(shipped = SHIPPED) {
  if (!probeIsSecret()) throw new Error("the secret scanner does not know the kit's probe token");
  const out = [];
  for (const a of shipped) {
    const checks = await a.kit.run();
    out.push({ id: a.id, manifest: a.manifest, checks, allowed: allowedLevel(checks) });
  }
  return out;
}

/** The dated live checks of docs/verified.json, by adapter id. */
export function liveChecks(read = () => readFileSync(new URL("../docs/verified.json", import.meta.url), "utf8")) {
  const found = new Map();
  for (const f of JSON.parse(read()).features ?? []) if (f.state === "live" && typeof f.id === "string" && f.id.startsWith("adapter-")) found.set(f.id.slice("adapter-".length), f);
  return found;
}

/** The faults between the manifests and what the kit shows, as sentences. Empty when they agree. Pure. */
export function problems(results, live = new Map()) {
  const out = [];
  for (const r of results) {
    let m;
    try {
      m = parseManifest(r.manifest);
    } catch (e) {
      out.push(`${r.id}: ${e.message}`);
      continue;
    }
    const level = m.certification?.level;
    if (level === undefined) { out.push(`${r.id}: the manifest has no certification level`); continue; }
    if (level === "deprecated") continue;
    if (level === "experimental" && r.allowed === "compatible") out.push(`${r.id}: every kit check passes, so the level is compatible, not experimental`);
    if ((level === "compatible" || level === "verified") && r.allowed !== "compatible") {
      const bad = r.checks.filter((c) => c.status !== "pass").map((c) => `${c.check} (${c.status})`).join(", ");
      out.push(`${r.id}: the level is ${level} but the kit shows ${bad}`);
    }
    if (level === "verified") {
      const f = live.get(r.id);
      const l = m.certification.live;
      if (f === undefined) out.push(`${r.id}: verified needs a live entry adapter-${r.id} in docs/verified.json`);
      else if (l?.date !== f.date || l?.evidence !== f.evidence) out.push(`${r.id}: the live check of the manifest is not the one in docs/verified.json`);
    }
  }
  return out;
}

const MARK = { pass: "pass", fail: "FAIL", "no-fixture": "no fixture" };

/** The report as text. */
export function report(results) {
  return results.flatMap((r) => {
    const level = r.manifest.certification?.level ?? "none";
    return [`${r.id}: manifest ${level}, kit allows ${r.allowed}`, ...r.checks.map((c) => `  ${c.check.padEnd(9)} ${MARK[c.status].padEnd(11)} ${c.note}`)];
  }).join("\n");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const results = await runKit();
  const faults = problems(results, liveChecks());
  if (process.argv.includes("--json")) console.log(JSON.stringify(results.map((r) => ({ id: r.id, level: r.manifest.certification?.level ?? null, allowed: r.allowed, checks: r.checks })), null, 2));
  else if (!process.argv.includes("--check")) console.log(report(results));
  if (process.argv.includes("--check")) {
    if (faults.length > 0) console.error(`adapter-kit: ${faults.length} fault(s)\n${faults.map((f) => `- ${f}`).join("\n")}`);
    else console.log(`adapter-kit: ok (${results.map((r) => `${r.id} ${r.manifest.certification.level}`).join(", ")})`);
  }
  process.exit(faults.length > 0 && process.argv.includes("--check") ? 1 : 0);
}
