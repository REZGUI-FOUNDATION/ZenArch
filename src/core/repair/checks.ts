// The first checks (P6-095). Each one only reads, and reads little: the end of a log, the header of a database, one
// small file per control document. What a state means is in docs/design/P6-090-self-repair.md.
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { statfs } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

import { defaultEnv, claudeConfigDir } from "../../adapters/claude-code/discover.ts";
import { sensorEntries } from "../../adapters/claude-code/sensor-entries.ts";
import { readAccepted } from "../../adapters/claude-code/sensors-accepted.ts";
import { defaultSensorPaths } from "../../adapters/claude-code/setup.ts";
import { loadPolicySettings } from "../../sensors/policy-settings.mjs";
import { AuditLog } from "../audit.ts";
import { parseDoc } from "../control.ts";
import { chatStates, canAnswer } from "../chat-ready.ts";
import { lastCheck } from "../claude-headless.ts";
import { listModels } from "../local-model-client.ts";
import { readKey, readSettings } from "../local-model.ts";
import { resolveInside } from "../paths.ts";
import type { Area, Check, CheckContext, Finding } from "./check.ts";
import { copyFacts } from "./documents.ts";
import { LiveParts } from "./live.ts";

const MB = 1024 * 1024;
export const DISK_LOW = 1024 * MB;
export const DISK_FULL = 200 * MB;
/** A document over this size is not parsed by a check. */
const MAX_DOC = 4 * MB;
const MAX_DOCS = 200;
/** An agent worked this long after the last event of the sensors: they are silent. */
const SILENT_MS = 10 * 60_000;
/** A line written this recently is not counted yet: after a long quiet, a session can write before its first hook runs. */
const GRACE_MS = 60_000;
/** The clock went back by more than this: waiting for it to pass would stop every action for too long. */
const CLOCK_FAR_MS = 2 * 60_000;
/** SQLite result codes SQLITE_CORRUPT and SQLITE_NOTADB (https://www.sqlite.org/rescode.html). */
const DAMAGED_DB = new Set([11, 26]);

const disk: Check = async (ctx) => {
  const free = await ctx.freeBytes(existsSync(ctx.home) ? ctx.home : path.dirname(ctx.home));
  const evidence = { freeMb: Math.floor(free / MB) };
  if (free >= DISK_LOW) return [{ part: "disk", state: "ok", evidence }];
  return [free < DISK_FULL ? { part: "disk", state: "broken", symptom: "disk-full", evidence } : { part: "disk", state: "weak", symptom: "disk-low", evidence }];
};

const audit: Check = (ctx) => {
  const log = new AuditLog(ctx.home);
  const problem = log.problem(ctx.now());
  if (problem === undefined) {
    ctx.live.auditHead = log.head();
    return [{ part: "audit", state: "ok", evidence: {} }];
  }
  if (problem.kind === "clock") return [{ part: "audit", state: "broken", symptom: "audit-clock-back", evidence: { aheadSeconds: Math.round(problem.aheadMs / 1000), far: problem.aheadMs > CLOCK_FAR_MS } }];
  return [{ part: "audit", state: "broken", symptom: "audit-tail-damaged", evidence: { file: problem.file } }];
};

const control: Check = async (ctx) => {
  const dir = resolveInside(ctx.home, "control");
  const names = existsSync(dir) ? readdirSync(dir).flatMap((n) => /^([a-z][a-z0-9-]{0,31})\.json$/.exec(n)?.[1] ?? []).sort() : [];
  const bad = new Map<string, string>();
  let large = 0;
  for (const [i, name] of names.slice(0, MAX_DOCS).entries()) {
    if (i % 8 === 7) await new Promise((r) => setImmediate(r));
    // The folder is resolved once, not once per file: a link is left to the reader that uses the document.
    const file = path.join(dir, `${name}.json`);
    const st = lstatSync(file, { throwIfNoEntry: false });
    if (st === undefined || !st.isFile()) continue;
    if (st.size > MAX_DOC) large += 1;
    else if (parseDoc(readFileSync(file, "utf8")) === undefined) bad.set(name, "not-json");
  }
  // The documents of the policy must also have the right shape: the engine refuses every action without it.
  for (const name of loadPolicySettings(ctx.home, ctx.now()).damaged) if (!bad.has(name)) bad.set(name, "wrong-shape");
  if (bad.size === 0) return [{ part: "control", state: "ok", evidence: { documents: names.length, tooLarge: large } }];
  return [...bad].map(([name, how]): Finding => ({ part: `control:${name}`, state: "broken", symptom: "document-damaged", evidence: { document: name, how, ...copyFacts(ctx.home, name, ctx.now()) } }));
};

const index: Check = (ctx) => {
  const file = resolveInside(ctx.home, "index.db");
  if (!existsSync(file)) return [{ part: "index", state: "ok", evidence: { built: false } }];
  const evidence = { built: true, sizeMb: Math.round(statSync(file).size / MB) };
  let db: DatabaseSync | undefined;
  try {
    // A reader of a WAL database creates two files beside it. With no write-ahead log there is nothing to share, so
    // the file is opened as immutable and the check leaves no trace (https://www.sqlite.org/uri.html).
    const url = pathToFileURL(file);
    if (!existsSync(`${file}-wal`)) url.searchParams.set("immutable", "1");
    db = new DatabaseSync(url, { readOnly: true });
    // The header, the schema and one row: a full integrity check reads the whole file.
    if (db.prepare("SELECT name FROM sqlite_master WHERE name = 'events'").get() !== undefined) db.prepare("SELECT id FROM events LIMIT 1").get();
    return [{ part: "index", state: "ok", evidence }];
  } catch (e) {
    const code = (e as { errcode?: number }).errcode;
    if (code === undefined || !DAMAGED_DB.has(code & 0xff)) throw e; // busy or locked is not damage
    return [{ part: "index", state: "broken", symptom: "index-unreadable", evidence: { ...evidence, sqlite: code } }];
  } finally {
    db?.close();
  }
};

function heartbeat(home: string): number | undefined {
  try {
    const at = Date.parse((JSON.parse(readFileSync(resolveInside(home, "sensors/heartbeat.json"), "utf8")) as { ts: string }).ts);
    return Number.isNaN(at) ? undefined : at;
  } catch {
    // silent: no readable heartbeat means none: the check then reads the sensors as never seen
    return undefined;
  }
}

/** A model can answer (18/12/2026): a Claude chat that proved it with a round trip, headless Claude whose last check or reply
 * answered (claude-headless.ts: checked on connect and after a failed run, never on a timer that spends the person's plan),
 * or the active local gateway that lists its models with its key. A bounded, read-only look; no gateway turned on means no request. Before the person chose an assistant
 * the first-run screen asks, so nothing is wrong yet. */
const model: Check = async (ctx) => {
  const headless = lastCheck(ctx.home)?.ok === true;
  const claude = headless || Object.values(chatStates(ctx.home, ctx.now().getTime())).some(canAnswer);
  const s = readSettings(ctx.home);
  let gateway = "off";
  if (s.local.enabled && s.local.endpoint !== "") {
    try {
      await listModels(s.local.endpoint, readKey(ctx.home), 3000);
      gateway = "up";
    } catch {
      // silent: a gateway that does not list its models is "down" in the evidence below
      gateway = "down";
    }
  }
  const evidence = { claude, headless, gateway, chosen: s.choice !== undefined };
  return s.choice === undefined || claude || gateway === "up" ? [{ part: "model", state: "ok", evidence }] : [{ part: "model", state: "weak", symptom: "model-none", evidence }];
};

const sensors: Check = (ctx) => {
  const e = sensorEntries(ctx.settingsFile, ctx.sensors);
  const beat = heartbeat(ctx.home);
  const minutes = beat === undefined ? -1 : Math.max(0, Math.round((ctx.now().getTime() - beat) / 60_000));
  const accepted = readAccepted(ctx.home, ctx.sensors);
  const evidence = { entries: e.state, accepted, missing: e.missing, expected: e.expected, gone: e.gone, lastEventMinutes: minutes };
  const say = (state: Finding["state"], symptom: NonNullable<Finding["symptom"]>): Finding[] => [{ part: "sensors", state, symptom, evidence }];
  if (e.state === "unreadable") return say("weak", "settings-unreadable");
  // Never installed, or removed by the human, is a choice. No entry, but they were accepted or an event once came:
  // something else took them away.
  if (e.state === "none") return accepted === "no" || (accepted === "unknown" && beat === undefined) ? [{ part: "sensors", state: "ok", evidence }] : say("broken", "sensors-missing");
  // They run another copy of ZenArch on this PC. Writing ours would take them away from it: only the human chooses.
  if (e.other > 0 && e.state !== "installed") return say("weak", "sensors-other-copy");
  if (e.state === "moved") return say("broken", "sensors-moved");
  if (e.state === "partial") return say("weak", "sensors-partial");
  const seen = ctx.live.agentSeenBy(ctx.now().getTime() - GRACE_MS);
  if (seen !== undefined && seen - (beat ?? 0) > SILENT_MS) return say("weak", "sensors-silent");
  return [{ part: "sensors", state: "ok", evidence }];
};

export const CHECKS: Record<Area, Check> = {
  disk, audit, control, index, sensors, model,
  plugin: (ctx) => ctx.live.findings("plugin"),
  adapter: (ctx) => ctx.live.findings("adapter"),
};

/** What the checks look at, with the real settings file and disk unless a test gives its own. */
export function checkContext(home: string, over: Partial<CheckContext> = {}): CheckContext {
  return {
    home,
    settingsFile: path.join(claudeConfigDir(defaultEnv()), "settings.json"),
    sensors: defaultSensorPaths(),
    live: new LiveParts(),
    now: () => new Date(),
    freeBytes: async (dir) => {
      const s = await statfs(dir);
      return s.bavail * s.bsize;
    },
    ...over,
  };
}
