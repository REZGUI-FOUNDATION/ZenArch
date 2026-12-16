// The repairs of the other parts (P6-098): the sensor entries, an isolated plugin, an adapter and the index.
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

import { recordAccepted, readAccepted } from "../../adapters/claude-code/sensors-accepted.ts";
import { planInstall, readSettings, writeSettings } from "../../adapters/claude-code/setup.ts";
import { replaceFile } from "../../sensors/replace-file.mjs";
import { resolveInside } from "../paths.ts";
import type { Step, StepContext, Undo } from "./steps.ts";

const bytes = (file: string): Buffer | undefined => (existsSync(file) ? readFileSync(file) : undefined);
const same = (a: Buffer | undefined, b: Buffer | undefined): boolean => (a === undefined || b === undefined ? a === b : a.equals(b));

/**
 * Put ZenArch's own hook entries back into the agent tool's settings, after a backup beside the file. Only the hooks:
 * the status line and the permission rule of the setup are the human's to add. Nothing else in the file changes.
 */
function putEntries(ctx: StepContext): Undo {
  const file = ctx.settingsFile;
  const before = bytes(file);
  const settings = readSettings(file);
  const { hooks } = planInstall({ hooks: settings["hooks"] ?? {} }, ctx.sensors).next as { hooks: unknown };
  if (!same(before, bytes(file))) throw new Error("the settings changed at this moment");
  writeSettings(file, { ...settings, hooks }, ctx.now());
  const wrote = bytes(file);
  return () => {
    // Someone else wrote since: their change is worth more than our undo.
    if (!same(wrote, bytes(file))) throw new Error("the settings changed since the repair");
    if (before === undefined) return rmSync(file);
    writeFileSync(`${file}.zenarch-undo.tmp`, before, { mode: 0o600 });
    replaceFile(`${file}.zenarch-undo.tmp`, file);
  };
}

export const PART_STEPS: Readonly<Record<string, Step>> = Object.freeze({
  /** May run alone with both switches on: only the very entries the human accepted at the setup. */
  "sensors.restore": (ctx: StepContext) => {
    if (readAccepted(ctx.home, ctx.sensors) !== "yes") throw new Error("not the entries the human accepted");
    return putEntries(ctx);
  },
  /** Always asks: the entries are new or changed. The yes is remembered. */
  "sensors.install": (ctx: StepContext) => {
    const undo = putEntries(ctx);
    recordAccepted(ctx.home, ctx.sensors, ctx.now());
    return undo;
  },
  "plugin.start": async (ctx: StepContext) => {
    const start = ctx.live.get(ctx.part)?.start;
    if (start === undefined) throw new Error("nothing to start");
    await start();
    return () => undefined;
  },
  "adapter.retry": async (ctx: StepContext) => {
    await ctx.live.get(ctx.part)?.retry?.();
    return () => undefined;
  },
  /** The index holds nothing the journal does not hold, so a damaged one is removed; the next reader builds it. */
  "index.remove": (ctx: StepContext) => {
    for (const name of readdirSync(ctx.home).filter((n) => /^index\.db(-wal|-shm|-journal)?$/.test(n))) rmSync(resolveInside(ctx.home, name), { force: true });
    return () => undefined;
  },
});
