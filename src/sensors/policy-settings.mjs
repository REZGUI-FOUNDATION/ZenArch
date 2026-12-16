// The policy settings as the policy hook reads them, with no server (P2-034, contract
// docs/design/P2-030-policy-engine.md). Four documents of the control state: policy.json (state, start of the
// watch, whether godmode sessions get the godmode rules), autonomy.json, deny.json, approvals.json and
// halt.json (the emergency stop, P2-051).
// Zero dependencies. A missing file means its default; a damaged one is named in `damaged` and never widens
// what an agent may do: a damaged policy.json turns godmode off, damaged rules or approvals are ignored.
import { readFileSync, statSync } from "node:fs";
import path from "node:path";

/** The policy document's defaults: watching (P2-115), godmode sessions keep the godmode rules. */
export const DEFAULT_POLICY = Object.freeze({ v: 1, state: "watching", since: undefined, godmode: true });

/** A policy document from parsed JSON; `undefined` when it is not one. Pure. */
export function parsePolicy(value) {
  if (value === null || typeof value !== "object" || value.v !== 1) return undefined;
  const { state, since, godmode } = value;
  if (state !== "watching" && state !== "on") return undefined;
  if (since !== undefined && (typeof since !== "string" || Number.isNaN(Date.parse(since)))) return undefined;
  if (typeof godmode !== "boolean") return undefined;
  return { v: 1, state, since, godmode };
}

/** The reason every action gets while ZenArch is stopped (P2-051). */
export const HALT_MESSAGE = "The human stopped everything in ZenArch. Wait until they resume.";

/** The stop document from parsed JSON; undefined when it is not one. Pure. */
export function parseHalt(value) {
  if (value === null || typeof value !== "object" || value.v !== 1 || typeof value.halted !== "boolean") return undefined;
  const out = { halted: value.halted };
  if (typeof value.since === "string") out.since = value.since;
  if (typeof value.by === "string") out.by = value.by;
  return out;
}

/** The engine's mode for a session: godmode only when the agent tool runs in bypassPermissions and the human left godmode on. Pure. */
export function modeOf(permissionMode, policy) {
  return permissionMode === "bypassPermissions" && policy?.godmode === true ? "godmode" : "normal";
}

function readJson(file) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch (err) {
    if (err?.code === "ENOENT") return { missing: true };
    return { damaged: true };
  }
  try {
    return { value: JSON.parse(text) };
  } catch {
    return { damaged: true };
  }
}

/** The budget stops file is read only up to this size (P4-041): the server writes at most 100 short entries. */
export const MAX_STOPS_BYTES = 64 * 1024;

/** A stops document older than this is ignored: the server that wrote it is off, and a stop must not outlive its reason. */
export const STOPS_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * The stops from parsed JSON: `{ v: 1, at: ISO time, stops: { "session:<id>": reason } }`; undefined when it is not one.
 * A document with no valid time, or older than 24 hours, gives no stop. Pure.
 */
export function parseStops(value, now = new Date()) {
  if (value === null || typeof value !== "object" || value.v !== 1 || value.stops === null || typeof value.stops !== "object" || Array.isArray(value.stops)) return undefined;
  const at = typeof value.at === "string" ? Date.parse(value.at) : Number.NaN;
  if (Number.isNaN(at) || now.getTime() - at > STOPS_MAX_AGE_MS) return {};
  const out = {};
  for (const [agent, reason] of Object.entries(value.stops)) if (typeof reason === "string" && reason !== "") out[agent] = reason.slice(0, 200);
  return out;
}

/** The register id of a Claude Code session, which an autonomy rule names as its `agent` (P4-035): `{ agent: "session:<id>" }`, or nothing. */
export function agentOf(sessionId) {
  return typeof sessionId === "string" && sessionId !== "" && sessionId.length <= 190 ? { agent: `session:${sessionId}` } : {};
}

const list = (value, key) => (value !== null && typeof value === "object" && value.v === 1 && Array.isArray(value[key]) ? value[key] : undefined);

/** The rules and the trusted list of one autonomy document; a damaged list trusts nothing and the rules still hold. Pure. */
function parseAutonomy(value) {
  const rules = list(value, "rules");
  if (rules === undefined) return undefined;
  const trusted = value.trustedProjects ?? [];
  const good = Array.isArray(trusted) && trusted.every((t) => typeof t === "string");
  return { rules, trusted: good ? trusted : [], good };
}

/** Read the four documents under `<data>/control/`. `trusted`: the human's trusted projects (P4-062). Never throws. */
export function loadPolicySettings(data, now = new Date()) {
  const dir = path.join(data, "control");
  const damaged = [];
  const read = (name, parse, fallback) => {
    const got = readJson(path.join(dir, `${name}.json`));
    if (got.missing) return fallback;
    const parsed = got.damaged ? undefined : parse(got.value);
    if (parsed === undefined) {
      damaged.push(name);
      return undefined;
    }
    return parsed;
  };
  const policy = read("policy", parsePolicy, DEFAULT_POLICY) ?? { ...DEFAULT_POLICY, godmode: false };
  const { rules: autonomy, trusted, good } = read("autonomy", parseAutonomy, undefined) ?? { rules: [], trusted: [], good: true };
  if (!good) damaged.push("autonomy");
  const approvals = read("approvals", (v) => list(v, "approvals"), []) ?? [];
  const deny = read("deny", (v) => list(v, "entries"), []);
  // A damaged stop file reads as stopped: it fails safe.
  const halted = read("halt", parseHalt, { halted: false })?.halted ?? true;
  // The stops of the budgets (P4-041): one bounded read; a missing, too large or damaged file stops nobody.
  let stops = {};
  try {
    const file = path.join(dir, "budget-stops.json");
    if (statSync(file).size <= MAX_STOPS_BYTES) stops = parseStops(JSON.parse(readFileSync(file, "utf8")), now) ?? {};
    else damaged.push("budget-stops");
  } catch (err) {
    if (err?.code !== "ENOENT") damaged.push("budget-stops");
  }
  return { policy, settings: { autonomy, approvals, deny: deny ?? [], halted, stops }, trusted, damaged };
}
