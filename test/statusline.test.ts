import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";

import { extractRateLimits, findGitBash, shellFor } from "../src/sensors/statusline.mjs";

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

function run(home: string, input: string, userCmd?: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, ZENARCH_HOME: home };
  delete env["ZENARCH_STATUSLINE_CMD"];
  if (userCmd !== undefined) env["ZENARCH_STATUSLINE_CMD"] = userCmd;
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
    assert.deepEqual(readdirSync(path.join(home, "sensors")), ["rate-limits.json"]);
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

  test("a hanging user command is stopped by the timeout", () => {
    const started = Date.now();
    const result = run(tempHome(), JSON.stringify(payload), `${node} -e "setTimeout(()=>{},60000)"`);
    assert.equal(result.status, 0);
    assert.ok(Date.now() - started < 8000);
  });

  test("a save that fails does not stop the user's line", () => {
    const home = tempHome();
    // ZENARCH_HOME below a regular file: the sensors folder cannot be created.
    const file = path.join(home, "plain");
    spawnSync(process.execPath, ["-e", `require("node:fs").writeFileSync(${JSON.stringify(file)}, "x")`]);
    const env = { ...process.env, ZENARCH_HOME: path.join(file, "inner"), ZENARCH_STATUSLINE_CMD: printBytes };
    const result = spawnSync(process.execPath, [WRAPPER], { input: JSON.stringify(payload), env });
    assert.equal(result.status, 0);
    assert.deepEqual([...result.stdout], BYTES);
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
