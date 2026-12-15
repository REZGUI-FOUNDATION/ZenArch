import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";

import { childTimeoutMs, extractRateLimits, extractSessionLine, findGitBash, shellFor } from "../src/sensors/statusline.mjs";

const WRAPPER = path.resolve("src/sensors/statusline.mjs");
const dirs: string[] = [];
function tempHome(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-statusline-"));
  dirs.push(dir);
  return dir;
}
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

// A cold Git Bash start on a slow CI runner can pass the wrapper's 2 s limit and kill the command before it
// prints. Tests that check the output give it 30 s; the hanging-command test passes null to keep the real 2 s.
const SLOW_RUNNER_MS = "30000";
function run(home: string, input: string, userCmd?: string, timeoutMs: string | null = SLOW_RUNNER_MS) {
  const env: NodeJS.ProcessEnv = { ...process.env, ZENARCH_HOME: home };
  delete env["ZENARCH_STATUSLINE_CMD"];
  delete env["ZENARCH_STATUSLINE_TIMEOUT_MS"];
  if (userCmd !== undefined) env["ZENARCH_STATUSLINE_CMD"] = userCmd;
  if (timeoutMs !== null) env["ZENARCH_STATUSLINE_TIMEOUT_MS"] = timeoutMs;
  return spawnSync(process.execPath, [WRAPPER], { input, env });
}

// A user command for the shell shellFor() picks: sh, Git Bash, or PowerShell (which needs the & call operator
// before a quoted program path).
const node = process.platform === "win32" && !findGitBash() ? `& "${process.execPath}"` : `"${process.execPath}"`;
const BYTES = [104, 195, 169, 27, 91, 51, 50, 109, 111, 107, 27, 91, 48, 109, 10, 10]; // "hé", an ANSI colour, "ok", reset, 2 newlines
const printBytes = `${node} -e "process.stdout.write(Buffer.from([${BYTES.join(",")}]))"`;
const echoStdin = `${node} -e "process.stdin.pipe(process.stdout)"`;

const limits = {
  five_hour: { used_percentage: 23.5, resets_at: 1738425600 },
  seven_day: { used_percentage: 41.2, resets_at: 1738857600 },
};
const payload = { session_id: "s1", transcript_path: "/x/t.jsonl", cwd: "/work", model: { display_name: "Opus" }, rate_limits: limits };

describe("statusline wrapper", () => {
  test("saves only rate_limits and a timestamp", () => {
    const home = tempHome();
    const result = run(home, JSON.stringify(payload));
    assert.equal(result.status, 0);
    assert.equal(result.stdout.length, 0);
    const saved = JSON.parse(readFileSync(path.join(home, "sensors", "rate-limits.json"), "utf8"));
    assert.deepEqual(Object.keys(saved).sort(), ["rate_limits", "ts"]);
    assert.deepEqual(saved.rate_limits, limits);
    assert.ok(!Number.isNaN(Date.parse(saved.ts)));
    const text = readFileSync(path.join(home, "sensors", "rate-limits.json"), "utf8");
    assert.ok(!text.includes("s1") && !text.includes("Opus") && !text.includes("/work"));
    assert.deepEqual(readdirSync(path.join(home, "sensors")).sort(), ["lines", "rate-limits.json"]);
    // P1-045: the session's line keeps only allow-listed fields, never paths.
    const line = readFileSync(path.join(home, "sensors", "lines", "s1.json"), "utf8");
    assert.deepEqual(Object.keys(JSON.parse(line)).sort(), ["model", "ts"]);
    assert.ok(!line.includes("/work") && !line.includes("t.jsonl"));
  });

  test("extractSessionLine keeps the allow-listed fields and refuses bad ids", () => {
    const full = { session_id: "abc-1", model: { display_name: "Opus 5.5" }, effort: { level: "high" }, cost: { total_cost_usd: 3 },
      context_window: { used_percentage: 8, context_window_size: 200000 }, prompt_cache: { warm: true, expires_at: 1738425600, hit_ratio: 0.9 } };
    assert.deepEqual(extractSessionLine(JSON.stringify(full)), { session: "abc-1", line: { model: "Opus 5.5", effort: "high", contextPct: 8, contextSize: 200000, cacheWarm: true, cacheExpiresAt: 1738425600, costUsd: 3 } });
    // P5-017: only cost.total_cost_usd is kept, and only a finite, non-negative number.
    for (const bad of [-1, "3", null, Infinity]) assert.equal(extractSessionLine(JSON.stringify({ ...full, cost: { total_cost_usd: bad } }))?.line.costUsd, undefined);
    assert.equal(JSON.stringify(extractSessionLine(JSON.stringify({ ...full, cost: { total_cost_usd: 1, total_lines_added: 5 } }))).includes("lines"), false);
    assert.equal(extractSessionLine(JSON.stringify({ ...full, session_id: "../x" })), undefined);
    assert.equal(extractSessionLine(JSON.stringify({ ...full, effort: { level: "turbo" } }))?.line.effort, undefined);
    assert.equal(extractSessionLine("not json"), undefined);
  });

  test("the user's command output passes through byte for byte", () => {
    const result = run(tempHome(), JSON.stringify(payload), printBytes);
    assert.equal(result.status, 0);
    assert.deepEqual([...result.stdout], BYTES);
  });

  test("the user's command gets the same stdin", () => {
    const input = JSON.stringify(payload);
    const result = run(tempHome(), input, echoStdin);
    assert.equal(result.stdout.toString("utf8"), input);
  });

  test("no rate_limits: no file, but the user's line still shows", () => {
    const home = tempHome();
    const result = run(home, JSON.stringify({ session_id: "s1" }), printBytes);
    assert.equal(result.status, 0);
    assert.deepEqual([...result.stdout], BYTES);
    assert.ok(!existsSync(path.join(home, "sensors", "rate-limits.json")));
  });

  test("bad JSON and empty input exit 0; the user's line still shows", () => {
    const home = tempHome();
    for (const input of ["{not json", ""]) {
      const result = run(home, input, printBytes);
      assert.equal(result.status, 0);
      assert.deepEqual([...result.stdout], BYTES);
    }
    assert.ok(!existsSync(path.join(home, "sensors", "rate-limits.json")));
  });

  test("a failing user command prints nothing and exits 0", () => {
    const result = run(tempHome(), JSON.stringify(payload), `${node} -e "process.exit(3)"`);
    assert.equal(result.status, 0);
    assert.equal(result.stdout.length, 0);
  });

  // P1-082: the command hangs for 60 s and the wrapper stops it after 2 s. Measured: about 2.05 s on Linux, about 3 s
  // on Windows, 8.025 s once on a busy dual-core Windows PC (an 8 s limit failed there). Half the hang still proves the
  // kill, with room for a slow machine.
  const HANG_MS = 60000;
  test("a hanging user command is stopped by the timeout", () => {
    const started = Date.now();
    const result = run(tempHome(), JSON.stringify(payload), `${node} -e "setTimeout(()=>{},${HANG_MS})"`, null);
    const elapsed = Date.now() - started;
    assert.equal(result.status, 0);
    assert.ok(elapsed < HANG_MS / 2, `took ${elapsed} ms`);
  });

  test("a save that fails does not stop the user's line", () => {
    const home = tempHome();
    // ZENARCH_HOME below a regular file: the sensors folder cannot be created.
    const file = path.join(home, "plain");
    spawnSync(process.execPath, ["-e", `require("node:fs").writeFileSync(${JSON.stringify(file)}, "x")`]);
    const env = { ...process.env, ZENARCH_HOME: path.join(file, "inner"), ZENARCH_STATUSLINE_CMD: printBytes, ZENARCH_STATUSLINE_TIMEOUT_MS: SLOW_RUNNER_MS };
    const result = spawnSync(process.execPath, [WRAPPER], { input: JSON.stringify(payload), env });
    assert.equal(result.status, 0);
    assert.deepEqual([...result.stdout], BYTES);
  });
});

describe("childTimeoutMs", () => {
  test("only a whole number from 100 to 30000 changes the 2 s default", () => {
    assert.equal(childTimeoutMs(undefined), 2000);
    assert.equal(childTimeoutMs("100"), 100);
    assert.equal(childTimeoutMs("30000"), 30000);
    for (const bad of ["", "99", "30001", "1e4", "-5", "2.5", " 500", "abc", "0x10"]) assert.equal(childTimeoutMs(bad), 2000, bad);
  });
});

describe("extractRateLimits", () => {
  test("accepts only a plain object", () => {
    assert.deepEqual(extractRateLimits(JSON.stringify({ rate_limits: { a: 1 } })), { a: 1 });
    for (const bad of [{ rate_limits: null }, { rate_limits: [1] }, { rate_limits: "x" }, {}, 5]) {
      assert.equal(extractRateLimits(JSON.stringify(bad)), undefined);
    }
    assert.equal(extractRateLimits("nope"), undefined);
  });
});

describe("shellFor (issue #45)", () => {
  const W = (...parts: string[]) => path.win32.join(...parts);
  const only = (...files: string[]) => (file: string) => files.includes(file);

  test("POSIX keeps sh through spawn's shell option", () => {
    assert.deepEqual(shellFor("echo hi", "linux", {}, only()), { file: "echo hi", args: [], shell: true });
  });

  test("Windows uses CLAUDE_CODE_GIT_BASH_PATH when the file exists", () => {
    const bash = W("D:", "Tools", "Git", "bin", "bash.exe");
    assert.deepEqual(shellFor("echo $((1+2))", "win32", { CLAUDE_CODE_GIT_BASH_PATH: bash }, only(bash)), {
      file: bash,
      args: ["-c", "echo $((1+2))"],
      shell: false,
    });
  });

  test("an invalid CLAUDE_CODE_GIT_BASH_PATH is ignored, like Claude Code does", () => {
    const usual = W("C:", "Program Files", "Git", "bin", "bash.exe");
    const env = { CLAUDE_CODE_GIT_BASH_PATH: "C:\\missing\\bash.exe", ProgramFiles: W("C:", "Program Files") };
    assert.equal(findGitBash(env, only(usual)), usual);
    assert.equal(findGitBash({ CLAUDE_CODE_GIT_BASH_PATH: "bash.exe" }, only("bash.exe")), undefined);
  });

  test("Git Bash is found from git.exe on PATH (cmd, bin and mingw64/bin)", () => {
    const root = W("E:", "PortableGit");
    const bash = W(root, "bin", "bash.exe");
    for (const dir of [W(root, "cmd"), W(root, "bin"), W(root, "mingw64", "bin")]) {
      const env = { PATH: `C:\\Windows\\System32;"${dir}"` };
      assert.equal(findGitBash(env, only(W(dir, "git.exe"), bash)), bash, dir);
    }
  });

  test("a bash.exe on PATH alone (for example WSL's) is never used", () => {
    const wsl = W("C:", "Windows", "System32", "bash.exe");
    const how = shellFor("ls", "win32", { PATH: W("C:", "Windows", "System32") }, only(wsl));
    assert.equal(how.file, "powershell.exe");
    assert.deepEqual(how.args, ["-NoProfile", "-NonInteractive", "-Command", "ls"]);
  });

  test("on this Windows machine a Bash-only command now works", { skip: process.platform !== "win32" || !findGitBash() }, () => {
    const result = run(tempHome(), JSON.stringify(payload), `echo "sum=$((1+2))"`);
    assert.equal(result.status, 0);
    assert.equal(result.stdout.toString("utf8").trim(), "sum=3");
  });
});
