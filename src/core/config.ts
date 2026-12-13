// Layered configuration: base pack, then user, then project, then runtime; a later layer wins.
// Objects merge key by key; arrays and other values are replaced whole.
// Each plugin is one row under "plugins": it can be turned off or given options.
// The user layer is read from <home>/config/config.json (readUserLayer); the file for the project
// layer is not decided yet, so the caller passes it in, like base and runtime.

import { readFileSync } from "node:fs";
import { z } from "zod";

import { resolveInside } from "./paths.ts";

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

/** Read the user layer from <home>/config/config.json. A missing file gives undefined; bad JSON throws. */
export function readUserLayer(home: string): unknown | undefined {
  const file = resolveInside(home, "config/config.json");
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} is not valid JSON: ${(error as Error).message}`);
  }
}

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
