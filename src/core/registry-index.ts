// The open plugin registry index (task P8-042, design docs/design/P8-040-registry.md).
// Pure parse and check of one index.json: strict entries, four sectors, the badges of the adoption path.
// A bad entry is refused with its reason; the other entries still load. Nothing here fetches or installs.

import { z } from "zod";

import { ManifestSchema, PLUGIN_KINDS, SENSITIVITY } from "./manifest.ts";

export const SECTORS = ["intelligence", "digital", "infrastructure-data", "physical"] as const;
export const BADGES = ["community", "checked", "recommended", "official"] as const;
/** The largest index ZenArch reads, in bytes of JSON text. */
export const MAX_INDEX_BYTES = 4 * 1024 * 1024;
export const MAX_ENTRIES = 5000;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const list = z.array(z.string().min(1).max(300)).max(50);
const https = z
  .string()
  .max(2000)
  .refine((v) => {
    try {
      return new URL(v).protocol === "https:";
    } catch {
      return false;
    }
  }, "an https address");

export const EntrySchema = z
  .object({
    name: ManifestSchema.shape.name,
    version: ManifestSchema.shape.version,
    kind: z.enum(PLUGIN_KINDS),
    sector: z.enum(SECTORS),
    summary: z.string().min(1).max(300),
    homepage: https,
    tarball: https,
    sha256: z.string().regex(/^[a-f0-9]{64}$/, "64 lowercase hex characters"),
    license: z.string().regex(/^[A-Za-z0-9.+-]{1,64}$/, "an SPDX id"),
    permissions: z.object({ fs: list, net: list, exec: list, actions: list }).strict(),
    sensitivity: z.enum(SENSITIVITY),
    badge: z.enum(BADGES),
    author: z.string().min(1).max(100),
    added: z.string().regex(DAY, "a day such as 2026-12-15"),
  })
  .strict();

export type RegistryEntry = z.infer<typeof EntrySchema>;

export interface RegistryIndex {
  updated: string;
  entries: RegistryEntry[];
  /** One line per refused entry: its position, its name when readable, and why. */
  refused: string[];
}

export type IndexResult = { ok: true; index: RegistryIndex } | { ok: false; error: string };

function reason(error: z.ZodError): string {
  return error.issues.map((i) => `${i.path.join(".") || "(entry)"}: ${i.message}`).join("; ");
}

/** Parse the text of an index. Fails whole only when the file itself is not an index. */
export function parseIndex(text: string): IndexResult {
  if (Buffer.byteLength(text, "utf8") > MAX_INDEX_BYTES) return { ok: false, error: `the index is larger than ${MAX_INDEX_BYTES} bytes` };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "the index is not JSON" };
  }
  const top = z.object({ v: z.literal(1), updated: z.string().regex(DAY), entries: z.array(z.unknown()).max(MAX_ENTRIES) }).strict().safeParse(raw);
  if (!top.success) return { ok: false, error: `not a registry index: ${reason(top.error)}` };
  const entries: RegistryEntry[] = [];
  const refused: string[] = [];
  const seen = new Set<string>();
  top.data.entries.forEach((item, i) => {
    const label = typeof (item as { name?: unknown })?.name === "string" ? ` (${String((item as { name: string }).name).slice(0, 80)})` : "";
    const parsed = EntrySchema.safeParse(item);
    if (!parsed.success) {
      refused.push(`entry ${i + 1}${label}: ${reason(parsed.error)}`);
      return;
    }
    const key = `${parsed.data.name}@${parsed.data.version}`;
    if (seen.has(key)) {
      refused.push(`entry ${i + 1}${label}: ${key} is listed twice`);
      return;
    }
    seen.add(key);
    entries.push(parsed.data);
  });
  return { ok: true, index: { updated: top.data.updated, entries, refused } };
}

/** Entries of one sector and, optionally, one badge, sorted by name then version as written. */
export function bySector(index: RegistryIndex, sector: (typeof SECTORS)[number], badge?: (typeof BADGES)[number]): RegistryEntry[] {
  return index.entries
    .filter((e) => e.sector === sector && (badge === undefined || e.badge === badge))
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}
