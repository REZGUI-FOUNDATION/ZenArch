// The manifests of the adapters that ship with ZenArch, by plugin name (P6-154). Read by the adapter kit
// (scripts/adapter-kit.mjs) and by GET /api/adapters, so both show the same level.
import { MANIFEST as claudeCode } from "./claude-code/plugin.ts";
import { MANIFEST as openclaw } from "./openclaw/plugin.ts";
import { MANIFEST as paperclip } from "./paperclip/plugin.ts";
import { MANIFEST as restBridge } from "./rest-bridge/plugin.ts";
import { MANIFEST as telegram } from "./telegram/plugin.ts";
import { parseManifest } from "../core/manifest.ts";
import type { CertificationLevel } from "../core/manifest.ts";

export const SHIPPED_MANIFESTS = { "claude-code": claudeCode, paperclip, openclaw, "rest-bridge": restBridge, telegram } as const;

export interface AdapterLevel { id: string; kind: string; level: CertificationLevel | null; live?: { date: string; evidence: string } }

/** The level each shipped adapter declares; `null` when a manifest states none. Pure. */
export function adapterLevels(): AdapterLevel[] {
  return Object.entries(SHIPPED_MANIFESTS).map(([id, raw]) => {
    const m = parseManifest(raw);
    return { id, kind: m.kind, level: m.certification?.level ?? null, ...(m.certification?.live === undefined ? {} : { live: m.certification.live }) };
  });
}
