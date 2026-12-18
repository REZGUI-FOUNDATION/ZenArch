// Profiles: a named set of choices applied in one step (task P8-062, design docs/design/P8-060-profiles.md).
// Pure format and check. A profile may make things stricter freely, but never goes below a floor, never
// allows spending money or a security change, and has no field for the deny lists, hooks, keys, gateway
// addresses or godmode: the strict shape refuses anything it does not name. The secret scanner runs over it.
import { z } from "zod";

import { redactDeep } from "../sensors/secrets.mjs";
import { ACTION_KINDS, type ActionKind, FLOORS, stricter } from "./autonomy.ts";
import { ManifestSchema } from "./manifest.ts";
import { checkQuiet, type QuietHours } from "./quiet-hours.ts";

export const MAX_PROFILE_BYTES = 64 * 1024;
/** The three view levels of docs/ui.md, by the ids the page stores (ui/src/lib/prefs.ts). */
export const VIEW_LEVELS = ["seat", "ops", "hq"] as const;
/** The tabs a profile may turn off: every tab but Settings, where the profile's undo lives. */
export const PROFILE_TABS = ["command", "needs", "sessions", "agents", "tasks", "quota", "health", "security", "plans"] as const;
/** Advanced modes a profile may turn on. None exists yet; godmode is never one of them. */
export const ADVANCED_MODES: readonly string[] = Object.freeze([]);
/** Kinds a profile may never allow: spending money and changing security settings (level L3). */
export const NEVER_ALLOW: readonly ActionKind[] = Object.freeze(["spend", "change-security-settings"]);

const ProfileSchema = z
  .object({
    v: z.literal(1),
    id: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, "an id such as solo-coder"),
    name: z.string().min(1).max(60),
    summary: z.string().min(1).max(300),
    level: z.enum(VIEW_LEVELS).default("seat"),
    tabs: z.object({ off: z.array(z.enum(PROFILE_TABS)).max(PROFILE_TABS.length) }).strict().default({ off: [] }),
    plugins: z
      .array(z.object({ name: ManifestSchema.shape.name, version: ManifestSchema.shape.version, from: z.literal("registry") }).strict())
      .max(20)
      .default([]),
    autonomy: z.array(z.object({ kind: z.enum(ACTION_KINDS), decision: z.enum(["allow", "ask", "deny"]) }).strict()).max(ACTION_KINDS.length).default([]),
    attention: z.object({ quietHours: z.unknown().nullable() }).strict().default({ quietHours: null }),
    advanced: z.array(z.string()).max(10).default([]),
  })
  .strict();

type Parsed = z.infer<typeof ProfileSchema>;
export type Profile = Omit<Parsed, "attention"> & { attention: { quietHours: QuietHours | null } };
export type ProfileResult = { ok: true; profile: Profile } | { ok: false; errors: string[] };

/** Read and check one profile file. Every reason is listed, so its author can fix them in one go. */
export function checkProfile(text: string): ProfileResult {
  if (Buffer.byteLength(text, "utf8") > MAX_PROFILE_BYTES) return { ok: false, errors: [`the profile is larger than ${MAX_PROFILE_BYTES} bytes`] };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["the profile is not JSON"] };
  }
  const found = Object.keys(redactDeep(raw).found);
  if (found.length > 0) return { ok: false, errors: [`the profile carries a secret (${found.join(", ")}): a profile never holds one`] };
  const parsed = ProfileSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join(".") || "(profile)"}: ${i.message}`) };
  const p = parsed.data;
  const errors: string[] = [];
  const kinds = new Set<string>();
  for (const rule of p.autonomy) {
    if (kinds.has(rule.kind)) errors.push(`autonomy: ${rule.kind} is listed twice`);
    kinds.add(rule.kind);
    const floor = FLOORS[rule.kind];
    if (floor !== undefined && stricter(rule.decision, floor) !== rule.decision) errors.push(`autonomy: ${rule.kind} may not go below "${floor}"`);
    if (rule.decision === "allow" && NEVER_ALLOW.includes(rule.kind)) errors.push(`autonomy: a profile never allows ${rule.kind}`);
  }
  if (new Set(p.tabs.off).size !== p.tabs.off.length) errors.push("tabs.off: a tab is listed twice");
  for (const mode of p.advanced) if (!ADVANCED_MODES.includes(mode)) errors.push(`advanced: "${mode.slice(0, 40)}" is not a known mode`);
  let quietHours: QuietHours | null = null;
  if (p.attention.quietHours !== null) {
    const q = checkQuiet(p.attention.quietHours);
    if (q.ok) quietHours = q.quiet;
    else errors.push(`attention.quietHours: ${q.why}`);
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, profile: { ...p, attention: { quietHours } } };
}
