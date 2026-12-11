// Layered configuration: base pack, then user, then project, then runtime; a later layer wins.
// Objects merge key by key; arrays and other values are replaced whole.
// Each plugin is one row under "plugins": it can be turned off or given options.
// This part only merges layers; reading them from files comes with storage (roadmap part 1.3).

import { z } from "zod";

/** The layers in the order they apply. */
export const LAYERS = ["base", "user", "project", "runtime"] as const;
export type LayerName = (typeof LAYERS)[number];

const PluginRow = z
  .object({ enabled: z.boolean().optional(), options: z.record(z.string(), z.unknown()).optional() })
  .strict();

/** One layer. Unknown top-level keys are kept for later parts of the core. */
export const LayerSchema = z.looseObject({ plugins: z.record(z.string(), PluginRow).optional() });
export type ConfigLayer = z.infer<typeof LayerSchema>;

export type Layers = Partial<Record<LayerName, unknown>>;

/** Check every layer and merge them in order. The inputs are not changed. */
export function mergeLayers(layers: Layers): ConfigLayer {
  let merged: Record<string, unknown> = {};
  for (const name of LAYERS) {
    const layer = layers[name];
    if (layer === undefined) continue;
    const result = LayerSchema.safeParse(layer);
    if (!result.success) {
      const problems = result.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`);
      throw new Error(`invalid ${name} config: ${problems.join("; ")}`);
    }
    merged = mergeObjects(merged, result.data);
  }
  return merged as ConfigLayer;
}

export interface PluginSettings {
  enabled: boolean;
  options: Record<string, unknown>;
}

/** The settings of one plugin in a merged config. A plugin with no row is on, with no options. */
export function pluginSettings(config: ConfigLayer, name: string): PluginSettings {
  const row = config.plugins?.[name];
  return { enabled: row?.enabled ?? true, options: row?.options ?? {} };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergeObjects(base: Record<string, unknown>, over: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(over)) {
    // Never let a config key reach Object.prototype.
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    const current = out[key];
    out[key] = isPlainObject(current) && isPlainObject(value) ? mergeObjects(current, value) : value;
  }
  return out;
}
