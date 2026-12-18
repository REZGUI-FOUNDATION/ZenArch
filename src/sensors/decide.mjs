// Decision hook (part 1 of #177): a PermissionRequest command hook. It writes a redacted request to
// <home>/decisions/pending/<id>.json, waits a bounded time for <home>/decisions/answers/<id>.json (written
// by ZenArch with temp file + rename) and prints only allow or deny (+ message), never updatedInput or
// updatedPermissions: ZenArch never grants itself a permission. It FAILS OPEN: no valid answer in time, or
// any error, means no output and exit 0. No network. Installed by `zenarch setup` (P2-011). No dependencies.
// It asks the policy engine first (P2-036): allow when a choice of the human allows (a remembered approval, an
// autonomy rule, a trusted folder, godmode), deny when the engine refuses, else the card.
// Docs (read 14/12/2026): https://code.claude.com/docs/en/hooks , "PermissionRequest input" and
// "PermissionRequest decision control" (exit code 2 is not a decision here; default timeout 600 s).
// P2-119 (#331): an answer counts only with the server's mac (answer-mac.mjs); a refused one is one journal line.
// Checked live (P2-010, 16/12/2026, Claude Code 2.1.346 on Windows 11): the native prompt is on screen about 2 s
// after the hook starts, while it still waits; exit 0 with no output leaves that prompt as it is; an answer from
// the card ends it. [TO VERIFY] what Claude Code does with a waiting hook once the human answers the native prompt.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { appendLine } from "./append-line.mjs";
import { macMatches, readKey } from "./answer-mac.mjs";
import { redactDeep } from "./secrets.mjs";
import { dataHome, truncateStrings } from "./observe.mjs";
import { evaluate } from "./policy-engine.mjs";
import { appendInbox, inboxEntry } from "./policy-inbox.mjs";
import { agentOf, loadPolicySettings, modeOf } from "./policy-settings.mjs";
import { sessionTrusted } from "./trusted-folders.mjs";
import { replaceFile } from "./replace-file.mjs";

const MAX_INPUT_BYTES = 1024 * 1024;
// As long as the code allows: the native prompt is never delayed, so a long wait costs nothing at the PC, and an
// answer from a phone needs the time. The hook entry's timeout (setup.ts) stays above it.
const MAX_WAIT_MS = 120_000;
const DEFAULT_WAIT_MS = MAX_WAIT_MS;
const POLL_MS = 250;
const MAX_MESSAGE = 500;

/** The wait in ms: ZENARCH_DECIDE_WAIT_MS when it is a whole number from 0 to 120000, else 120000. */
export function waitMs(env = process.env) {
  const raw = env.ZENARCH_DECIDE_WAIT_MS?.trim();
  if (!raw || !/^\d{1,6}$/.test(raw)) return DEFAULT_WAIT_MS;
  return Math.min(Number(raw), MAX_WAIT_MS);
}

/** The pending record for a PermissionRequest payload, or undefined for anything else. Secrets redacted. */
export function pendingRequest(text, id, now = new Date(), wait = DEFAULT_WAIT_MS) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    // silent: a hook fails open: input it cannot read is left to Claude Code, which asks you itself
    return undefined;
  }
  if (parsed === null || typeof parsed !== "object" || parsed.hook_event_name !== "PermissionRequest") return undefined;
  const pick = (v, n) => (typeof v === "string" ? v.slice(0, n) : undefined);
  return {
    v: 1,
    id,
    ts: now.toISOString(),
    expires: new Date(now.getTime() + wait).toISOString(),
    session_id: pick(parsed.session_id, 200),
    agent_id: pick(parsed.agent_id, 200),
    cwd: pick(parsed.cwd, 1000),
    permission_mode: pick(parsed.permission_mode, 50),
    tool_name: pick(parsed.tool_name, 200) ?? "unknown",
    tool_input: truncateStrings(redactDeep(parsed.tool_input ?? null).value),
  };
}

/** The hook output for an answer file's text, or undefined when the answer is not a clean allow or deny. */
export function hookOutput(text) {
  let answer;
  try {
    answer = JSON.parse(text);
  } catch {
    // silent: an answer file that is not JSON is no answer
    return undefined;
  }
  if (answer === null || typeof answer !== "object") return undefined;
  let decision;
  if (answer.behavior === "allow") decision = { behavior: "allow" };
  else if (answer.behavior === "deny") {
    decision = { behavior: "deny" };
    if (typeof answer.message === "string" && answer.message.trim()) decision.message = answer.message.trim().slice(0, MAX_MESSAGE);
  } else return undefined;
  return { hookSpecificOutput: { hookEventName: "PermissionRequest", decision } };
}

/**
 * The hook output for an answer file, only when its mac matches the key (P2-119); else `{ reason }`:
 * `no-key`, `malformed` or `bad-mac`. The hook then prints nothing, as for any other failure.
 */
export function verifiedOutput(text, id, key) {
  if (key === undefined) return { reason: "no-key" };
  const output = hookOutput(text);
  if (output === undefined) return { reason: "malformed" };
  const answer = JSON.parse(text);
  return macMatches(key, id, answer.behavior, answer.message, answer.mac) ? { output } : { reason: "bad-mac" };
}

/** One journal line for an answer the hook refused: the id and the reason, never the file's content. */
export function logRefused(home, id, reason, now = new Date()) {
  const dir = path.join(home, "events");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const entry = { v: 1, id: randomUUID(), ts: now.toISOString(), type: "decision.refused", source: "decide", data: { request: id, reason } };
  appendLine(path.join(dir, `${entry.ts.slice(0, 10)}.jsonl`), `${JSON.stringify(entry)}\n`);
}

/** A plan or a question is the human's to answer: no rule, mode or approval says yes to it. */
const HUMAN_ONLY = new Set(["ExitPlanMode", "AskUserQuestion"]);

/**
 * True when an engine `allow` comes from the human's own choice. The default table ("it only reads") does not count:
 * the agent tool was about to ask, by the human's rules there, so only another choice of theirs may answer for them:
 * godmode, a remembered approval, an autonomy rule, or a trusted folder (the one way an edit is allowed by the table).
 */
const chosen = ({ rule, kind }) => rule !== "mode:normal" || kind === "edit-project-files";

/**
 * The policy engine's answer first (P2-036): `allow` when a choice of the human allows, `deny` when the engine
 * refuses, else undefined and the request goes to the card. Returns `{ output, entry }`. Any error means undefined (fail open).
 */
export function engineAnswer(text, data, userHome = homedir(), now = new Date()) {
  try {
    const p = JSON.parse(text);
    if (p === null || typeof p !== "object" || p.hook_event_name !== "PermissionRequest" || typeof p.tool_name !== "string") return undefined;
    const { policy, settings, trusted, damaged } = loadPolicySettings(data);
    if (damaged.includes("deny")) return undefined;
    const mode = modeOf(p.permission_mode, policy);
    const cwd = typeof p.cwd === "string" ? p.cwd : "/";
    const r = evaluate({ source: "agent", ...agentOf(p.session_id), project: path.basename(cwd), trusted: sessionTrusted(trusted, p, { home: userHome, data }), mode, tool: p.tool_name, input: p.tool_input, cwd, home: userHome, data }, settings);
    if (r.decision === "ask" || (r.decision === "allow" && (HUMAN_ONLY.has(p.tool_name) || !chosen(r)))) return undefined;
    const decision = r.decision === "allow" ? { behavior: "allow" } : { behavior: "deny", message: `ZenArch: ${r.why}`.slice(0, MAX_MESSAGE) };
    const logged = r.decision === "deny" || r.rule.startsWith("approval:");
    const entry = logged ? inboxEntry(r, { session: p.session_id, tool: p.tool_name, mode, source: "agent", hook: "PermissionRequest" }, now) : undefined;
    return { output: { hookSpecificOutput: { hookEventName: "PermissionRequest", decision } }, entry };
  } catch {
    // silent: a hook fails open: when the engine cannot decide, Claude Code asks you itself
    return undefined;
  }
}

/** Write the pending record: temp file + rename, owner-only. Also used by the permission tool of headless runs. */
export function writePending(home, record) {
  const dir = path.join(home, "decisions", "pending");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  mkdirSync(path.join(home, "decisions", "answers"), { recursive: true, mode: 0o700 });
  const temp = path.join(dir, `${record.id}.${process.pid}.tmp`);
  writeFileSync(temp, `${JSON.stringify(record)}\n`, { mode: 0o600 });
  replaceFile(temp, path.join(dir, `${record.id}.json`));
}

function main() {
  // stdin must close within 2 s; otherwise give up quietly rather than hold the prompt.
  setTimeout(() => started || process.exit(0), 2000).unref();
  const chunks = [];
  let size = 0;
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    const home = dataHome();
    const wait = waitMs();
    const id = randomUUID();
    const engine = home === undefined || wait === 0 || size > MAX_INPUT_BYTES ? undefined : engineAnswer(Buffer.concat(chunks).toString("utf8"), home);
    if (engine !== undefined) {
      try {
        if (engine.entry !== undefined) appendInbox(home, engine.entry);
      } catch {
        // silent: the answer still holds; only its audit line is lost
      }
      process.stdout.write(`${JSON.stringify(engine.output)}\n`);
      process.exit(0);
    }
    const record = home === undefined || size > MAX_INPUT_BYTES ? undefined : pendingRequest(Buffer.concat(chunks).toString("utf8"), id, new Date(), wait);
    // A question needs its own answer, which Allow or Deny cannot give: it stays in the session.
    if (record === undefined || wait === 0 || record.tool_name === "AskUserQuestion") process.exit(0);
    // The server ends the card when this process is gone (decisions-moved.ts).
    record.pid = process.pid;
    const pending = path.join(home, "decisions", "pending", `${id}.json`);
    const answer = path.join(home, "decisions", "answers", `${id}.json`);
    const done = (output) => {
      for (const file of [pending, answer]) rmSync(file, { force: true });
      if (output !== undefined) process.stdout.write(`${JSON.stringify(output)}\n`);
      process.exit(0);
    };
    try {
      writePending(home, record);
    } catch {
      // silent: a request that cannot be written down goes back to Claude Code, which asks you itself (fails open)
      done(undefined);
    }
    const deadline = Date.now() + wait;
    const tick = () => {
      try {
        // The server took the request away: the session moved on, so nobody waits for this answer.
        if (!existsSync(pending)) return done(undefined);
        if (existsSync(answer)) {
          const result = verifiedOutput(readFileSync(answer, "utf8"), id, readKey(home));
          if (result.reason !== undefined) logRefused(home, id, result.reason);
          return done(result.output);
        }
      } catch {
        return done(undefined);
      }
      if (Date.now() >= deadline) return done(undefined);
      setTimeout(tick, POLL_MS);
    };
    tick();
  };
  process.stdin.on("data", (chunk) => {
    size += chunk.length;
    if (size <= MAX_INPUT_BYTES) chunks.push(chunk);
  });
  process.stdin.on("end", start);
  process.stdin.on("error", () => process.exit(0));
}

// Run only as a script, not when a test imports the helpers.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
