// Update checker and installer for the running server (#111, board-approved item G).
// Mode off: nothing is ever fetched. Notify or auto: one registry GET at most every 24 h.
// Auto: install only when no write has been in flight for 30 s; the caller then restarts the server.
import { compareVersions, fetchLatest, logRollback, npmInstall, readUpdateConfig, writeUpdateConfig } from "../core/update.ts";
import type { UpdateConfig, UpdateMode } from "../core/update.ts";
import type { Activity } from "./http.ts";

export const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
export const IDLE_BEFORE_INSTALL_MS = 30_000;
const TICK_MS = 60 * 60 * 1000;
const POLL_MS = 5_000;

export interface InstallDecision {
  mode: UpdateMode;
  updateAvailable: boolean;
  inFlight: number;
  /** Milliseconds since the last write finished (0 is not meaningful while inFlight > 0). */
  idleMs: number;
}

/** Auto mode installs only when a newer version exists and no write or chat has run for 30 s. */
export function shouldInstallNow(d: InstallDecision): boolean {
  return d.mode === "auto" && d.updateAvailable && d.inFlight === 0 && d.idleMs >= IDLE_BEFORE_INSTALL_MS;
}

export function isUpdateAvailable(cfg: UpdateConfig, current: string): boolean {
  return cfg.latest !== undefined && compareVersions(cfg.latest, current) > 0;
}

export type InstallResult = { ok: true; version: string } | { ok: false; error: string };

export interface CheckerDeps {
  home: string;
  current: string;
  fetch?: typeof fetch;
  /** Runs the npm install and returns its exit code. Default: npm install -g zenarch@latest. */
  install?: () => Promise<number>;
  /** Called after a successful install that auto mode started: restart the server. */
  restart?: () => void;
  activity?: Activity;
  now?: () => number;
}

export interface UpdateChecker {
  /** Fetch the latest version if the mode allows it and the last check is over 24 h old. */
  checkIfDue(): Promise<void>;
  /** Log the rollback line, run npm install, report the result. One install at a time. */
  installNow(): Promise<InstallResult>;
  /** One auto-mode decision; installs and restarts when it is safe. Exposed for tests. */
  autoTick(): Promise<boolean>;
  /** After a mode change: check if due, and start auto polling if it applies. */
  refresh(): void;
  start(): void;
  stop(): void;
}

export function createUpdateChecker(deps: CheckerDeps): UpdateChecker {
  const now = deps.now ?? Date.now;
  let installing = false;
  let tick: NodeJS.Timeout | undefined;
  let poll: NodeJS.Timeout | undefined;

  const checkIfDue = async (): Promise<void> => {
    const cfg = readUpdateConfig(deps.home);
    if (cfg.mode === "off") return;
    if (cfg.lastCheck !== undefined && now() - Date.parse(cfg.lastCheck) < CHECK_EVERY_MS) return;
    try {
      const latest = await fetchLatest(deps.fetch);
      // Read again: the mode may have changed during the request.
      writeUpdateConfig(deps.home, { ...readUpdateConfig(deps.home), lastCheck: new Date(now()).toISOString(), latest });
    } catch {
      // silent: offline is normal on a laptop: the check runs again each hour, and `zenarch update` prints its own error
      return; // offline or registry down: try again at the next hourly tick
    }
    ensurePolling();
  };

  const installNow = async (): Promise<InstallResult> => {
    const cfg = readUpdateConfig(deps.home);
    if (installing) return { ok: false, error: "an install is already running" };
    if (!isUpdateAvailable(cfg, deps.current) || cfg.latest === undefined) return { ok: false, error: "no newer version is known" };
    installing = true;
    try {
      logRollback(deps.home, deps.current, cfg.latest, new Date(now()));
      const code = await (deps.install ?? (() => npmInstall("ignore")))();
      return code === 0 ? { ok: true, version: cfg.latest } : { ok: false, error: `npm exited with code ${code}` };
    } finally {
      installing = false;
    }
  };

  const autoTick = async (): Promise<boolean> => {
    const cfg = readUpdateConfig(deps.home);
    const act = deps.activity ?? { inFlight: 0, lastEnd: 0 };
    const idleMs = act.inFlight > 0 ? 0 : now() - act.lastEnd;
    if (!shouldInstallNow({ mode: cfg.mode, updateAvailable: isUpdateAvailable(cfg, deps.current), inFlight: act.inFlight, idleMs })) return false;
    stopPolling();
    const result = await installNow();
    if (result.ok) deps.restart?.();
    return result.ok;
  };

  function stopPolling(): void {
    if (poll !== undefined) clearInterval(poll);
    poll = undefined;
  }

  function ensurePolling(): void {
    const cfg = readUpdateConfig(deps.home);
    if (cfg.mode !== "auto" || !isUpdateAvailable(cfg, deps.current) || poll !== undefined) return;
    poll = setInterval(() => void autoTick(), POLL_MS);
    poll.unref();
  }

  return {
    checkIfDue,
    installNow,
    autoTick,
    refresh() {
      void checkIfDue();
      ensurePolling();
    },
    start() {
      void checkIfDue();
      ensurePolling();
      tick = setInterval(() => void checkIfDue(), TICK_MS);
      tick.unref();
    },
    stop() {
      if (tick !== undefined) clearInterval(tick);
      tick = undefined;
      stopPolling();
    },
  };
}
