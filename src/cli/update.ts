// zenarch update: check the npm registry for a newer version, only when asked (#111).
import { codeLine } from "../core/problems.ts";
import { compareVersions, fetchLatest, logRollback, npmInstall, readUpdateConfig, writeUpdateConfig, type UpdateMode } from "../core/update.ts";
import { ensureHome, zenarchHome } from "../core/paths.ts";
import { version, type Io } from "./main.ts";
import { terminalWaiter, type Waiter } from "./waiting.ts";

export interface UpdateDeps {
  fetch?: typeof fetch;
  /** Runs the install command and returns its exit code. */
  install?: () => Promise<number>;
  now?: () => Date;
  /** The moving line while the registry is asked (P6-146). */
  waiter?: Waiter;
}

const USAGE = "Usage: zenarch update [--yes | --status | --auto on|notify|off]";
const INSTALL = "npm install -g zenarch@latest";

const MEANING: Record<UpdateMode, string> = {
  off: "Automatic checks are off. ZenArch contacts the registry only when you run `zenarch update`.",
  notify: "Notify: while the server runs, ZenArch checks registry.npmjs.org at most once a day and tells you when a newer version exists. It never installs.",
  auto: "On: while the server runs, ZenArch checks registry.npmjs.org at most once a day and tells you when a newer version exists. It never installs without your command.",
};

export async function runUpdate(args: string[], io: Io, deps: UpdateDeps = {}): Promise<number> {
  const now = deps.now ?? (() => new Date());
  const [flag, value, ...extra] = args;
  const home = ensureHome(zenarchHome());
  if (flag === "--status" && value === undefined) {
    const c = readUpdateConfig(home);
    io.out([`Mode: ${c.mode}`, `Last check: ${c.lastCheck ?? "never"}`, `Latest seen: ${c.latest ?? "unknown"}`].join("\n"));
    return 0;
  }
  if (flag === "--auto" && extra.length === 0 && (value === "on" || value === "notify" || value === "off")) {
    const mode: UpdateMode = value === "on" ? "auto" : value;
    writeUpdateConfig(home, { ...readUpdateConfig(home), mode });
    io.out(`${MEANING[mode]}\nAutomatic checks send a plain GET to registry.npmjs.org, at most once a day, only while the server runs, and only when the mode is notify or on.`);
    return 0;
  }
  if (flag !== undefined && (flag !== "--yes" || value !== undefined)) {
    io.err(USAGE);
    return 2;
  }
  const current = version();
  let latest: string;
  try {
    latest = await (deps.waiter ?? terminalWaiter()).during("Checking for a newer version", () => fetchLatest(deps.fetch), "The registry is slow to answer.");
  } catch (e) {
    io.err(`Could not check for updates: ${(e as Error).message}.`);
    io.err(codeLine("ZEN-UPD-01", "zenarch update"));
    return 1;
  }
  writeUpdateConfig(home, { ...readUpdateConfig(home), lastCheck: now().toISOString(), latest });
  if (compareVersions(latest, current) <= 0) {
    io.out(`ZenArch ${current} is up to date`);
    return 0;
  }
  if (flag !== "--yes") {
    io.out(`ZenArch ${latest} is available (you have ${current}). Upgrade: ${INSTALL}\nor run: zenarch update --yes`);
    return 0;
  }
  const rollback = logRollback(home, current, latest, now());
  io.out(`Installing ZenArch ${latest}. To go back: ${rollback}`);
  const code = await (deps.install ?? (() => npmInstall()))();
  if (code !== 0) io.err(`npm exited with code ${code}`);
  if (code !== 0) io.err(codeLine("ZEN-UPD-02", "zenarch doctor"));
  return code === 0 ? 0 : 1;
}
