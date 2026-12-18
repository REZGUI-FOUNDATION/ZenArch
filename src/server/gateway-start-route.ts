// POST /api/gateways/start { kind } (docs/local-model.md "Installed but off"): the "Start it" button of a gateway that is
// installed but not running. The request goes through requestAction (kind `app.start`, source human), so the policy
// engine and the audit log see it like any other action. The program path is never in the request: the kind picks a row of
// gateway-install.ts, and only a file that exists there is started, with no shell and no arguments. Then the route waits
// for the gateway's own port to answer. The audit line names the kind and nothing else.
import { spawn } from "node:child_process";
import type { Handler } from "../core/request-action.ts";
import { requestAction } from "../core/request-action.ts";
import { get, KNOWN_PLACES } from "../core/gateway-discovery.ts";
import type { Place } from "../core/gateway-discovery.ts";
import { appFileOf, INSTALL_SIGNS } from "../core/gateway-install.ts";
import type { Env, InstallSign } from "../core/gateway-install.ts";
import { reportProblem } from "../core/problem-log.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const START_PATH = "/api/gateways/start";

export interface StartDeps {
  env?: Env;
  signs?: readonly InstallSign[];
  places?: readonly Place[];
  /** Start the program file; resolves when the process exists. Tests never start a real program. */
  start?: (file: string) => Promise<void>;
  /** How long to wait for the port (45 s: an app on a weak PC can take that long) and how often to look. */
  waitMs?: number;
  stepMs?: number;
}

/** Spawn without a shell, no arguments, detached; ZenArch's own tokens are not passed on to the app. */
export function startProgram(file: string): Promise<void> {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith("ZENARCH_")));
  return new Promise((resolve, reject) => {
    const child = spawn(file, [], { shell: false, detached: true, stdio: "ignore", env });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function gatewayStartRoute(home: string, deps: StartDeps = {}): Route {
  const places = deps.places ?? KNOWN_PLACES;
  const start = deps.start ?? startProgram;
  /** Something answers at one of the gateway's places (any answer: a key may be needed). */
  const answers = async (kind: string): Promise<boolean> => {
    const ports = places.filter((p) => p.kind === kind);
    const rows = await Promise.all(ports.map((p) => get(new URL(`http://127.0.0.1:${p.port}/v1/models`), 16 * 1024, 1500)));
    return rows.some((a) => a !== "absent");
  };
  return async (req, res, url) => {
    if (url.pathname !== START_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const kind = typeof body === "object" && body !== null ? (body as Record<string, unknown>)["kind"] : undefined;
    if (typeof kind !== "string" || !(deps.signs ?? INSTALL_SIGNS).some((s) => s.kind === kind)) return reply(res, 400, { error: "kind is the kind of a gateway ZenArch can start" });
    if (await answers(kind)) return reply(res, 200, { up: true, started: false });
    const handler: Handler = async () => {
      const file = appFileOf(kind, deps.env, deps.signs);
      if (file === undefined) throw new Error("the app is not at its place any more");
      await start(file);
      return true;
    };
    const out = await requestAction({ kind: "app.start", target: kind, params: {}, source: { kind: "human" } }, { home, handlers: { "app.start": handler } });
    if (out.outcome === "refused" || out.outcome === "asks") return reply(res, out.rule === "params" ? 400 : 403, { error: out.why, rule: out.rule });
    if (out.outcome === "failed") {
      reportProblem("ZEN-CONN-05", { part: `gateway:${kind}` });
      return reply(res, 502, { error: "the app could not be started", code: "ZEN-CONN-05" });
    }
    const until = Date.now() + (deps.waitMs ?? 45_000);
    while (Date.now() < until) {
      await sleep(deps.stepMs ?? 1000);
      if (await answers(kind)) return reply(res, 200, { up: true, started: true });
    }
    return reply(res, 200, { up: false, started: true });
  };
}
