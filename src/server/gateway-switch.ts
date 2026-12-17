// Making another saved gateway the active one (P6-132, design P6-125 part 5), and the person's "always" choice.
// Shared by the watcher (only when the person saved "always") and by POST /api/assistant/switch. The "always" choice is
// one small file, `gateway-switch.json`, in the ZenArch home: `{ "always": true }`. Off by default; never silent
// (rule 5): the watcher says so in its state and in the audit each time it switches.
import { readFileSync, writeFileSync } from "node:fs";
import { listModels } from "../core/local-model-client.ts";
import type { ErrorCode } from "../core/local-model-client.ts";
import { codeOf } from "../core/local-model-client.ts";
import { readKey, readSettings, useGateway } from "../core/local-model.ts";
import { chooseModel, routesOf } from "../core/model-choice.ts";
import { resolveInside } from "../core/paths.ts";

const FILE = "gateway-switch.json";

export function readAlways(home: string): boolean {
  try {
    return (JSON.parse(readFileSync(resolveInside(home, FILE), "utf8")) as { always?: unknown }).always === true;
  } catch {
    return false;
  }
}

export function writeAlways(home: string, always: boolean): void {
  writeFileSync(resolveInside(home, FILE), `${JSON.stringify({ always })}\n`, { mode: 0o600 });
}

/** The state of one saved gateway from the light GET /models (never a chat request). */
export type Light = { ok: true; models: string[] } | { ok: false; code: ErrorCode; status?: number | undefined };

export async function lightCheck(home: string, id: string, ms = 5000): Promise<Light> {
  const g = readSettings(home).gateways.find((x) => x.id === id);
  if (g === undefined) return { ok: false, code: "gateway-error" };
  try {
    // The saved key of this gateway goes to its own saved endpoint, as everywhere.
    return { ok: true, models: await listModels(g.endpoint, readKey(home, id), ms) };
  } catch (e) {
    return { ok: false, code: codeOf(e), status: (e as { status?: number }).status };
  }
}

/** "" (automatic) when the gateway lists its own automatic route, else the first chat model; undefined when it lists nothing usable. */
export function modelFor(models: readonly string[]): string | undefined {
  if (routesOf(models).some((r) => r.group === "auto")) return chooseModel(models) === undefined ? undefined : "";
  return chooseModel(models);
}

export type SwitchResult = { ok: true; model: string } | { ok: false; code: string };

/** Make `id` active, with a model it really lists. Checks the gateway first: a closed gateway is never made active. */
export async function switchTo(home: string, id: string): Promise<SwitchResult> {
  if (!readSettings(home).gateways.some((g) => g.id === id)) return { ok: false, code: "unknown" };
  const light = await lightCheck(home, id);
  if (!light.ok) return { ok: false, code: light.code };
  const model = modelFor(light.models);
  if (model === undefined) return { ok: false, code: "no-model" };
  useGateway(home, id, model);
  return { ok: true, model };
}
