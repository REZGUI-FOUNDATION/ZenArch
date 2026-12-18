// The plugin manifest: the "zenarch" field of a plugin's package.json, checked with zod.
// It declares what the plugin is, which services it provides and needs, and the permissions it asks for.
// Permissions are declared only in this part; enforcement and isolation come later (roadmap rule 11).

import { z } from "zod";

/** Services that only the core owns. The policy engine and the deny list are never plugins. */
export const RESERVED_SERVICES: readonly string[] = Object.freeze(["policy", "deny-list", "audit", "registry"]);

const NAME = /^(@[a-z0-9-]+\/)?[a-z0-9][a-z0-9.-]*$/;
const SERVICE = /^[a-z][a-z0-9-]*$/;
// Semantic version: MAJOR.MINOR.PATCH with an optional pre-release and build part.
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;

/** The kinds of plugin, one per axis of extension. */
export const PLUGIN_KINDS = [
  "adapter-orchestrator",
  "adapter-harness",
  "adapter-provider",
  "adapter-bot",
  "adapter-device",
  "lead-role",
  "ui",
  "domain-pack",
  "policy",
  "automation",
  "theme",
] as const;

/** Data sensitivity, from S0 (public) to S3 (protected). A plugin declares the highest level it touches. */
export const SENSITIVITY = ["S0", "S1", "S2", "S3"] as const;

/** How far an adapter has been proved (P6-154, docs/design/P6-150-honest-status.md section 5). The kit decides the first two; a dated live check is needed for the third. */
export const CERTIFICATION_LEVELS = ["experimental", "compatible", "verified", "deprecated"] as const;
export type CertificationLevel = (typeof CERTIFICATION_LEVELS)[number];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (d: string): boolean => DAY.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);

/** The live check of a tool: when a person tried it on a real setup, and the file or link that records it. */
const live = z
  .object({
    date: z.string().refine(isDay, "the live check date is a real day as YYYY-MM-DD"),
    evidence: z.string().min(1, "the live check needs evidence").max(300),
  })
  .strict();

const certification = z
  .object({ level: z.enum(CERTIFICATION_LEVELS), live: live.optional() })
  .strict()
  .superRefine((c, ctx) => {
    if (c.level === "verified" && c.live === undefined) ctx.addIssue({ code: "custom", path: ["live"], message: "verified needs a live check with a date and evidence" });
  });

const service = z.string().regex(SERVICE, "service names are lowercase words joined by hyphens");
const list = z.array(z.string().min(1)).default([]);

export const ManifestSchema = z
  .object({
    name: z.string().max(214).regex(NAME, "plugin names follow npm package naming, in lowercase"),
    version: z.string().regex(SEMVER, "version must be a semantic version such as 1.0.0"),
    kind: z.enum(PLUGIN_KINDS),
    provides: z.array(service).default([]),
    requires: z.array(service).default([]),
    permissions: z
      .object({ fs: list, net: list, exec: list, actions: list })
      .strict()
      .default({ fs: [], net: [], exec: [], actions: [] }),
    sensitivity: z.enum(SENSITIVITY).default("S1"),
    certification: certification.optional(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/, "sha256 is 64 lowercase hex characters").optional(),
  })
  .strict()
  .superRefine((manifest, ctx) => {
    for (const name of manifest.provides) {
      if (RESERVED_SERVICES.includes(name)) {
        ctx.addIssue({ code: "custom", path: ["provides"], message: `"${name}" is owned by the core` });
      }
    }
    if (new Set(manifest.provides).size !== manifest.provides.length) {
      ctx.addIssue({ code: "custom", path: ["provides"], message: "a service is listed twice" });
    }
  });

export type Manifest = z.infer<typeof ManifestSchema>;

/** Thrown when a manifest does not match the contract; the message lists every problem. */
export class ManifestError extends Error {
  override name = "ManifestError";
}

/** Check a manifest and return it with defaults filled in. */
export function parseManifest(input: unknown): Manifest {
  const result = ManifestSchema.safeParse(input);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`);
    throw new ManifestError(`invalid plugin manifest: ${problems.join("; ")}`);
  }
  return result.data;
}
