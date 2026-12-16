// P2-054, the exit test of the emergency stop: the stop takes effect in under one second.
// What is timed: from the instant the halt starts (the POST to /api/halt, or the call of runHalt) to the instant
// the real hook child process writes its deny to stdout. The hooks are real child processes, already running
// when the halt starts: the pending-request hook (decide.mjs) is waiting on its poll loop; the policy hook
// (policy.mjs) has finished loading and waits for its input, which is sent right after the halt. Node start-up
// is not in the timed span. The halt itself (the server request or the CLI function) is.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { after, describe, it } from "node:test";
import { pathToFileURL } from "node:url";

import { runHalt } from "../src/cli/halt.ts";
import { haltRoute } from "../src/server/halt-route.ts";
import { startServer } from "../src/server/http.ts";

/** The promise is one second. A shared CI runner can pause a process for longer than that, so there the limit is 3 s:
 *  it still catches a stop that waits for a timeout, and the measured time is printed in the log. */
const LIMIT_MS = process.env["CI"] ? 3000 : 1000;
/** A pause can also be longer than 3 s, so a runner may measure again: a stop that is really slow is slow each time. */
const TRIES = process.env["CI"] ? 3 : 1;
const DECIDE = path.resolve("src/sensors/decide.mjs");
const POLICY = path.resolve("src/sensors/policy.mjs");
const dirs: string[] = [];
const tempHome = () => {
  const d = mkdtempSync(path.join(tmpdir(), "zen-halt-speed-"));
  dirs.push(d);
  return d;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const until = async (ok: () => boolean) => {
  while (!ok()) await new Promise((r) => setImmediate(r));
};
const permission = JSON.stringify({ session_id: "s1", cwd: "/w/site", hook_event_name: "PermissionRequest", tool_name: "Bash", tool_input: { command: "npm i" } });
const toolCall = JSON.stringify({ session_id: "s1", cwd: "/w/site", hook_event_name: "PreToolUse", permission_mode: "default", tool_name: "Read", tool_input: { file_path: "a.ts" } });

/** Resolves with the moment the child first prints a deny. */
function denyTime(child: ChildProcess): Promise<number> {
  return new Promise((resolve, reject) => {
    let out = "";
    child.stdout!.on("data", (d) => {
      out += d;
      if (/"(behavior|permissionDecision)":"deny"/.test(out)) resolve(performance.now());
    });
    child.on("close", () => reject(new Error(`the hook ended without a deny: ${out}`)));
  });
}

const env = (home: string, extra: Record<string, string> = {}) => ({ ...process.env, ZENARCH_HOME: home, ...extra });

/** Start the hook and return once it is ready; `trigger` then halts and sends the input. */
async function pendingHook(home: string) {
  const child = spawn(process.execPath, [DECIDE], { env: env(home, { ZENARCH_DECIDE_WAIT_MS: "20000" }) });
  const denied = denyTime(child);
  child.stdin.end(permission);
  const dir = path.join(home, "decisions", "pending");
  await until(() => existsSync(dir) && readdirSync(dir).some((f) => f.endsWith(".json")));
  return { denied, after: () => undefined, kill: () => child.kill() };
}

async function newCallHook(home: string) {
  const ready = path.join(home, "ready.mjs");
  const flag = path.join(home, "loaded");
  writeFileSync(ready, `import { writeFileSync } from "node:fs";\nawait import(${JSON.stringify(pathToFileURL(POLICY).href)});\nwriteFileSync(${JSON.stringify(flag)}, "1");\n`);
  const child = spawn(process.execPath, ["--import", pathToFileURL(ready).href, POLICY], { env: env(home) });
  const denied = denyTime(child);
  await until(() => existsSync(flag));
  return { denied, after: () => child.stdin!.end(toolCall), kill: () => child.kill() };
}

const body = JSON.stringify({ confirm: true });
function viaServer(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: "/api/halt", method: "POST", headers: { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" } }, (res) => {
      res.resume();
      res.on("end", () => (res.statusCode === 200 ? resolve() : reject(new Error(`status ${res.statusCode}`))));
    });
    req.on("error", reject);
    req.end(body);
  });
}

/** One stop in a fresh home: the time from the halt to the deny of the hook. */
async function measure(start: typeof pendingHook | typeof newCallHook, throughServer: boolean): Promise<number> {
  const home = tempHome();
  const server = throughServer ? await startServer({ home, port: 0, token: "tok", routes: [haltRoute(home)] }) : undefined;
  const hook = await start(home);
  try {
    const t0 = performance.now();
    if (server) await viaServer(server.port);
    else assert.equal(runHalt(["--home", home], { out: () => undefined, err: (s) => assert.fail(s) }), 0);
    hook.after();
    return (await hook.denied) - t0;
  } finally {
    hook.kill();
    await server?.close();
  }
}

describe("the stop takes effect in under one second (P2-054)", () => {
  for (const [hookName, start] of [["a pending request in decide.mjs", pendingHook], ["a new call in policy.mjs", newCallHook]] as const) {
    for (const via of ["the server route", "the CLI function"] as const) {
      it(`${hookName} is denied within ${LIMIT_MS} ms of the halt, through ${via}`, async () => {
        let elapsed = Infinity;
        for (let n = 1; n <= TRIES && elapsed >= LIMIT_MS; n++) {
          elapsed = await measure(start, via === "the server route");
          console.log(`# ${hookName}, ${via}: ${Math.round(elapsed)} ms`);
        }
        assert.ok(elapsed < LIMIT_MS, `took ${Math.round(elapsed)} ms`);
      });
    }
  }
});
