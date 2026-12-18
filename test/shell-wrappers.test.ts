import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { fixedDeny } from "../src/sensors/deny-list.mjs";
import { classifyShell } from "../src/sensors/shell-risk.mjs";
import { splitShell } from "../src/sensors/shell.mjs";

// Issue #781: a shell wrapper must never hide its inner script from the risk and deny checks.
const o = { cwd: "/home/u/p", home: "/home/u" };
const level = (command: string, tool = "Bash") => classifyShell(command, { ...o, tool }).level;

describe("inner scripts of shell wrappers (#781)", () => {
  it("bash -lc is inspected like bash -c (the bug-hunt test)", () => {
    assert.equal(level("bash -lc 'rm -rf /etc'"), level("bash -c 'rm -rf /etc'"));
    assert.equal(level("bash -lc 'rm -rf /etc'"), "L3");
  });

  it("combined and separate flags, every POSIX shell, every quoting form", () => {
    for (const c of [
      "bash -c 'rm -rf /etc'", "bash -lc 'rm -rf /etc'", "bash -ec 'rm -rf /etc'", "bash -cl 'rm -rf /etc'", "bash -l -c 'rm -rf /etc'",
      "bash --login -c 'rm -rf /etc'", "bash -o pipefail -c 'rm -rf /etc'", "bash -c -- 'rm -rf /etc'", "/bin/bash -xc 'rm -rf /etc'",
      "sh -c 'rm -rf /etc'", "zsh -c 'rm -rf /etc'", "dash -c 'rm -rf /etc'", `bash -c "rm -rf /etc"`, "bash -c rm\\ -rf\\ /etc",
      "sudo bash -lc 'rm -rf /etc'", "env A=1 sh -ec 'ls; rm -rf /etc'",
    ]) assert.equal(level(c), "L3", c);
  });

  it("the fixed deny list sees the inner script too", () => {
    const deny = (command: string) => fixedDeny({ tool: "Bash", input: { command }, ...o })?.id;
    assert.equal(deny("bash -c 'rm -rf ~'"), "D5");
    assert.equal(deny("bash -lc 'rm -rf ~'"), "D5");
    assert.equal(deny("sh -ec 'cd /tmp && rm -rf ~'"), "D5");
  });

  it("cmd /c and PowerShell -Command in their usual spellings", () => {
    for (const c of ["cmd /c del 'C:\\x'", "cmd.exe /C del 'C:\\x'", "cmd /s /k rd 'C:\\x'", "cmd /r rd 'C:\\x'"]) assert.equal(level(c), "L3", c);
    for (const c of [
      "pwsh -c Remove-Item -Recurse /etc", "pwsh -Command Remove-Item -Recurse /etc", "powershell -NoProfile -command 'Remove-Item /etc'",
      "powershell.exe -Com Remove-Item /etc", "pwsh --command Remove-Item /etc", "powershell /c Remove-Item /etc",
    ]) {
      assert.equal(level(c), "L3", c);
      assert.equal(level(c, "PowerShell"), "L3", c);
    }
  });

  it("nested wrappers are followed to a fixed depth, and deeper is not safe", () => {
    assert.equal(level(`bash -lc "sh -c 'zsh -c \\"rm -rf /etc\\"'"`), "L3");
    assert.equal(level(`pwsh -c "cmd /c bash -lc 'rm -rf /etc'"`), "L3");
    let deep = "ls";
    for (let n = 0; n < 8; n++) deep = `eval ${deep}`;
    assert.equal(splitShell(deep).ok, false);
  });

  it("a wrapper whose script cannot be read fails closed (L2 or higher), never safe", () => {
    for (const c of ["bash -c", "bash -lc", "pwsh -EncodedCommand cgBtACAALQByAGYAIAAvAA==", "pwsh -ec cgBtAA==", "powershell -e cgBtAA==",
      "cmd /c", "bash -c $'rm -rf /etc'", "pwsh -NoProfile Remove-Item C:\\x"]) {
      assert.equal(splitShell(c).ok, false, c);
      assert.notEqual(level(c), "L0", c);
      assert.notEqual(level(c), "L1", c);
    }
  });

  it("a plain inner script does not raise the wrapper above its own L2", () => {
    assert.equal(level("bash -lc 'git status'"), "L2");
    assert.equal(level("pwsh -NoProfile -Command Get-ChildItem"), "L2");
  });
});
