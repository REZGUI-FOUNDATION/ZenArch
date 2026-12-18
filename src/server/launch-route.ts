// /api/chat/launch and /api/chat/pick-folder (#162): open a new chat-ready Claude Code session in a
// visible terminal. The browser never sends a path: it sends an index into launch.json, and folders
// enter that file only through the OS folder dialog that opens on this machine. The terminal and the
// dialog run without a shell and are injectable, so tests never open a window. Token, Host and Origin
// ran in http.ts; readJsonWrite adds the same-origin, JSON and size checks. Both writes are audited,
// with no path in the entry. Never `claude -p`; godmode only as the allow-listed --permission-mode bypassPermissions.
import { execFile, spawn } from "node:child_process";
import path from "node:path";
import { AuditLog } from "../core/audit.ts";
import { cleanClaudeEnv, commandFor, detectTerminal, encodeCommand, folderExists, launchPlan, parseChoice, readFolders, saveFolder, writeScript } from "../core/launch.ts";
import type { ChannelKind, LaunchPlan } from "../core/launch.ts";
import { prepareChannel, realSyncInput } from "../cli/plugin-sync.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const LAUNCH_PATH = "/api/chat/launch";
export const PICK_FOLDER_PATH = "/api/chat/pick-folder";
export const LAUNCH_GAP_MS = 5000;
export const DIALOG_TIMEOUT_MS = 5 * 60 * 1000;

export type DialogResult = { folder: string } | { cancelled: true } | { unavailable: true };

export interface LaunchDeps {
  platform: NodeJS.Platform;
  /** What a launch opens here, or null. */
  detect(): string | null;
  /** Start the terminal; rejects when it cannot start. */
  start(plan: LaunchPlan): Promise<void>;
  /** The OS folder dialog on this machine. */
  pick(): Promise<DialogResult>;
  now(): number;
  /** The channel plugin is ready for this folder (P1-071): the launch loads it with the development flag. Either way
   * Claude Code asks to accept a warning at every start (https://code.claude.com/docs/en/channels, read 18/12/2026),
   * so only the `--channels` path may run minimized; the others open in front and only from "Advanced". */
  pluginReady(folder: string): boolean | ChannelKind;
}

/** Spawn without a shell, detached, no stdio, ZENARCH_CHAT=1; resolves once the process started. */
export function startTerminal(plan: LaunchPlan): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(plan.cmd, plan.args, { shell: false, detached: true, stdio: "ignore", cwd: plan.cwd, env: { ...cleanClaudeEnv(), ZENARCH_CHAT: "1", ...(plan.home === undefined ? {} : { ZENARCH_HOME: plan.home }) } });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

type Run = { out: string } | { cancelled: true } | { missing: true };

function run(cmd: string, args: string[]): Promise<Run> {
  return new Promise((resolve) => {
    execFile(cmd, args, { shell: false, timeout: DIALOG_TIMEOUT_MS, windowsHide: false, maxBuffer: 64 * 1024 }, (err, stdout) => {
      if (err === null) return resolve({ out: String(stdout) });
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return resolve({ missing: true });
      resolve({ cancelled: true });
    });
  });
}

const WINDOWS_DIALOG = "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; if ($d.ShowDialog() -eq 'OK') { [Console]::Out.Write($d.SelectedPath) }";

/** The folder dialog per platform: PowerShell on Windows, osascript on macOS, zenity then kdialog on Linux. */
export async function osPick(platform: NodeJS.Platform = process.platform): Promise<DialogResult> {
  let r: Run;
  if (platform === "win32") r = await run("powershell.exe", ["-NoProfile", "-STA", "-EncodedCommand", encodeCommand(WINDOWS_DIALOG)]);
  else if (platform === "darwin") r = await run("osascript", ["-e", "POSIX path of (choose folder)"]);
  else {
    r = await run("zenity", ["--file-selection", "--directory"]);
    if ("missing" in r) r = await run("kdialog", ["--getexistingdirectory"]);
  }
  if ("missing" in r) return { unavailable: true };
  if ("cancelled" in r) return { cancelled: true };
  const text = r.out.trim();
  return text === "" ? { cancelled: true } : { folder: text };
}

/** The real channel choice: first bring the plugin files in step with the running ZenArch (audited when they change). */
export function realChannel(home: string, platform: NodeJS.Platform, onWritten: (written: string[]) => void = () => undefined): (folder: string) => ChannelKind {
  return (folder) => {
    const r = prepareChannel(platform, folder, realSyncInput(home));
    if (r.written.length > 0) onWritten(r.written);
    return r.mode;
  };
}

export function launchRoute(home: string, overrides: Partial<LaunchDeps> = {}): Route {
  const platform = overrides.platform ?? process.platform;
  const deps: LaunchDeps = { platform, detect: () => detectTerminal(platform), start: startTerminal, pick: () => osPick(platform), now: Date.now, pluginReady: realChannel(home, platform, (written) => log("chat.plugin-sync", { written })), ...overrides };
  let audit: AuditLog | undefined;
  let picking = false;
  let lastLaunch = Number.NEGATIVE_INFINITY;
  const log = (action: string, detail: unknown): void => {
    audit ??= new AuditLog(home);
    audit.append({ actor: "board", action, target: "launch", detail });
  };

  return async (req, res, url) => {
    if (url.pathname === LAUNCH_PATH && (req.method === "GET" || req.method === "HEAD")) {
      return reply(res, 200, { folders: readFolders(home), terminal: deps.detect(), command: commandFor(deps.platform) });
    }
    if (url.pathname !== LAUNCH_PATH && url.pathname !== PICK_FOLDER_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};

    if (url.pathname === PICK_FOLDER_PATH) {
      if (picking) return reply(res, 409, { error: "a folder dialog is already open" });
      picking = true;
      try {
        const r = await deps.pick();
        if ("unavailable" in r) return reply(res, 501, { error: "no folder dialog on this machine" });
        if ("cancelled" in r) {
          log("chat.pick-folder", { result: "cancelled" });
          return reply(res, 200, { cancelled: true });
        }
        const folder = path.resolve(r.folder);
        if (!folderExists(folder)) return reply(res, 400, { error: "that is not a folder" });
        const folders = saveFolder(home, folder);
        log("chat.pick-folder", { result: "picked" });
        return reply(res, 200, { folder, folders });
      } finally {
        picking = false;
      }
    }

    // POST /api/chat/launch
    const index = b["folder"] === undefined ? 0 : b["folder"];
    const folders = readFolders(home);
    if (folders.length === 0) return reply(res, 400, { error: "pick a folder first" });
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= folders.length) return reply(res, 400, { error: "folder must be an index into the saved folders" });
    const folder = folders[index] as string;
    let choice;
    try {
      choice = parseChoice(b["model"], b["effort"], b["mode"]);
    } catch (e) {
      return reply(res, 400, { error: (e as Error).message });
    }
    if (deps.now() - lastLaunch < LAUNCH_GAP_MS) return reply(res, 429, { error: "wait a few seconds before launching again" });
    lastLaunch = deps.now();
    const terminal = deps.detect();
    if (terminal === null) {
      log("chat.launch", { terminal: null });
      return reply(res, 200, { ok: false, copy: commandFor(deps.platform) });
    }
    const plugin = deps.pluginReady(folder);
    // Only the allowed `--channels` path asks nothing. Any other path shows a warning in a visible terminal, so it starts only
    // from "Advanced: Claude in a terminal" (advanced: true), never by default.
    const channel = plugin === true ? "plugin" : plugin === false ? "server" : plugin;
    if (channel !== "plugin" && b["advanced"] !== true) {
      lastLaunch = Number.NEGATIVE_INFINITY;
      log("chat.launch", { terminal, channel, result: "needs-advanced" });
      return reply(res, 200, { ok: false, advanced: true, channel });
    }
    const minimized = channel === "plugin" && deps.platform === "win32";
    try {
      const script = deps.platform === "win32" ? undefined : writeScript(home, folder, true, choice, plugin);
      const plan = launchPlan(deps.platform, { wt: terminal === "wt", plugin, minimized, folder, home, choice, ...(script === undefined ? {} : { script }), terminal });
      await deps.start(plan);
    } catch {
      return reply(res, 500, { error: "the terminal could not be started" });
    }
    saveFolder(home, folder);
    log("chat.launch", { terminal, model: choice.model ?? null, effort: choice.effort ?? null, mode: choice.mode ?? null, channel, minimized });
    return reply(res, 200, { ok: true, terminal, channel, minimized, startedAt: new Date(deps.now()).toISOString() });
  };
}
