// Undo of the connect (P1-105, design docs/design/P1-064-connect-claude-code.md). Shown, then clicked: the GET
// answer of /api/connect-claude carries an `undo` view with an id; POST /api/connect-claude/undo { plan } restores
// the backup byte for byte, only while the settings file is still exactly what ZenArch wrote (its SHA-256 is kept
// in the ZenArch home). When there was no file before, the undo removes the file under the same condition. The
// browser sends only the id: the file and the backup are named by the server from its own state, never by the browser.
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { recordAccepted } from "../adapters/claude-code/sensors-accepted.ts";
import { AuditLog } from "../core/audit.ts";
import { readConnectState, saveConnectState, sha256 } from "../core/claude-connect-state.ts";
import { DamagedDocument } from "../core/control.ts";
import type { ConnectState } from "../core/claude-connect-state.ts";
import { requestAction } from "../core/request-action.ts";
import type { Handler } from "../core/request-action.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";
import { replaceFile } from "../sensors/replace-file.mjs";

export const CONNECT_UNDO_PATH = "/api/connect-claude/undo";

export type UndoView =
  | { available: true; mode: "restore" | "remove"; id: string }
  | { available: false; reason: string };

type Active = Extract<ConnectState, { active: true }>;
interface Look { view: UndoView; state?: Active; backup?: Buffer; current?: Buffer }

const no = (reason: string): Look => ({ view: { available: false, reason } });

function look(home: string, file: string): Look {
  let state: ConnectState | undefined;
  try {
    state = readConnectState(home);
  } catch (e) {
    if (e instanceof DamagedDocument) return no("ZenArch's record of the connect is damaged, so nothing is undone");
    throw e;
  }
  if (state === undefined || !state.active) return no("there is nothing to undo");
  let current: Buffer;
  try {
    current = readFileSync(file);
  } catch {
    return no("the settings file is gone or cannot be read, so it is left alone");
  }
  if (sha256(current) !== state.wrote) return no("the settings file changed after ZenArch wrote it, so it is left alone");
  if (!state.hadFile) return { view: { available: true, mode: "remove", id: sha256(Buffer.concat([current, Buffer.from("\0remove")])) }, state, current };
  if (state.backup === null) return no("the backup is missing, so nothing is undone");
  const backupFile = path.join(path.dirname(file), state.backup);
  let backup: Buffer;
  try {
    backup = readFileSync(backupFile);
  } catch {
    return no("the backup is missing, so nothing is undone");
  }
  if (sha256(backup) !== state.backupSha) return no("the backup changed, so nothing is undone");
  return { view: { available: true, mode: "restore", id: sha256(Buffer.concat([current, Buffer.from("\0"), backup])) }, state, backup, current };
}

/** What the card may offer: an undo, or why not. Reads only. */
export function undoView(home: string, file: string): UndoView {
  return look(home, file).view;
}

export type UndoResult = { undone: true; mode: "restore" | "remove" } | { undone: false; undo: UndoView };

/** Look again and undo only when the id is the one the human saw. The audit goes first; then the write. */
export function applyUndo(home: string, file: string, wanted: string, audit: (mode: "restore" | "remove") => void): UndoResult {
  const l = look(home, file);
  if (!l.view.available || l.view.id !== wanted || l.state === undefined) return { undone: false, undo: l.view };
  audit(l.view.mode);
  if (l.view.mode === "remove") {
    unlinkSync(file);
  } else if (l.backup !== undefined) {
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, l.backup, { mode: 0o600 });
    replaceFile(tmp, file);
  }
  recordAccepted(home, false); // the human took the entries out: their absence is no fault (P6-098)
  try {
    saveConnectState(home, { v: 1, active: false });
  } catch {
    // silent: the file no longer matches the written text, so a second undo is refused anyway.
  }
  return { undone: true, mode: l.view.mode };
}

/** POST /api/connect-claude/undo: the same path as the connect (requestAction, human source, halt, audit). */
export function connectUndoRoute(home: string, file: () => string, changed: () => void = () => undefined): Route {
  return async (req, res, url) => {
    if (url.pathname !== CONNECT_UNDO_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
    const handler: Handler = (h, action, now) =>
      applyUndo(h, file(), String(action.params["plan"]), (mode) => {
        new AuditLog(h).append({ actor: "human", action: "claude.connect-undo", target: "claude-code", detail: { mode } }, { at: now });
      });
    const out = await requestAction({ kind: "claude.connect-undo", target: "claude-code", params: b, source: { kind: "human" } }, { home, handlers: { "claude.connect-undo": handler } });
    if (out.outcome === "done") {
      const r = out.result as UndoResult;
      if (r.undone) changed();
      if (r.undone) return reply(res, 200, { undone: true, mode: r.mode });
      return reply(res, 409, { undone: false, error: "the undo shown cannot be done now", undo: r.undo });
    }
    if (out.outcome === "failed") return reply(res, 500, { error: "nothing was changed" });
    return reply(res, out.rule === "params" ? 400 : 403, { error: out.why, rule: out.rule });
  };
}
