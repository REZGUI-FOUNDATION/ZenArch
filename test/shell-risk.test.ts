import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { classify } from "../src/sensors/risk.mjs";
import { classifyShell } from "../src/sensors/shell-risk.mjs";
import { splitShell, stripWrappers } from "../src/sensors/shell.mjs";

const at = (command: string, tool = "Bash") => classifyShell(command, { cwd: "/w/site", home: "/u", tool });
const level = (command: string, tool = "Bash") => at(command, tool).level;

describe("splitting shell commands (P2-111)", () => {
  it("splits on ; && || | & and newlines, and keeps quoted text whole", () => {
    const s = splitShell(`ls -la && git push | tee "a b.txt"; echo 'x;y' & pwd\nwhoami`);
    assert.deepEqual(s.commands.map((c) => c.words[0]), ["ls", "git", "tee", "echo", "pwd", "whoami"]);
    assert.deepEqual(s.commands[3]?.words, ["echo", "x;y"]);
    assert.equal(s.ok, true);
  });

  it("records redirect targets and ignores descriptor copies", () => {
    assert.deepEqual(splitShell("npm test > out.log 2>&1").commands[0], { words: ["npm", "test"], redirects: ["out.log"] });
    assert.deepEqual(splitShell("echo x >>a &>b").commands[0]?.redirects, ["a", "b"]);
  });

  it("follows bash -c, pwsh -Command, cmd /c, eval and $( ), and marks them not safe to split", () => {
    const s = splitShell(`echo $(rm -rf ~)`);
    assert.equal(s.ok, false);
    assert.ok(s.commands.some((c) => c.words.join(" ") === "rm -rf ~"));
    assert.ok(splitShell(`bash -c "git push --force"`).commands.some((c) => c.words[1] === "push"));
    assert.ok(splitShell(`pwsh -Command Remove-Item -Recurse x`, "powershell").commands.some((c) => c.words[0] === "Remove-Item"));
    assert.ok(splitShell(`cmd /c del x`).commands.some((c) => c.words[0] === "del"));
  });

  it("open quotes, here-docs, subshells and script blocks are not safe to split", () => {
    for (const text of [`echo "open`, "cat <<EOF\nx\nEOF", "(cd a && ls)", "echo `id`"]) assert.equal(splitShell(text).ok, false, text);
    assert.equal(splitShell("Get-ChildItem | ForEach-Object { Remove-Item $_ }", "powershell").ok, false);
  });

  it("PowerShell keeps backslashes in paths", () => {
    assert.deepEqual(splitShell(`Remove-Item C:\\temp\\x`, "powershell").commands[0]?.words, ["Remove-Item", "C:\\temp\\x"]);
  });

  it("strips sudo, env, nohup, xargs and assignments", () => {
    assert.deepEqual(stripWrappers(["sudo", "-u", "root", "env", "A=1", "rm", "-rf", "x"]), ["rm", "-rf", "x"]);
    assert.deepEqual(stripWrappers(["xargs", "-n", "1", "rm"]), ["rm"]);
  });
});

describe("risk of a shell command (P2-111)", () => {
  it("read-only commands are L0, in Bash and PowerShell", () => {
    for (const c of ["ls -la", "git status", "git -C sub log --oneline", "cat a | grep b | wc -l", "find . -name x", "git branch -a"]) assert.equal(level(c), "L0", c);
    for (const c of ["Get-ChildItem", "Get-Content a.txt | Select-String x"]) assert.equal(level(c, "PowerShell"), "L0", c);
  });

  it("a compound command takes the highest level of its parts", () => {
    assert.deepEqual(at("git status && git push"), { level: "L2", kind: "git-push", why: "pushes to a remote" });
    assert.equal(level("ls && git push --force origin main"), "L3");
    assert.equal(level("ls; rm -rf /tmp/x"), "L3");
  });

  it("what cannot be split safely is L2 or higher, never lower", () => {
    assert.equal(level("echo $(whoami)"), "L2");
    assert.equal(level(`echo "open`), "L2");
    assert.equal(level("echo `rm -rf /tmp/x`"), "L3");
  });

  it("writes, deletes, pushes, publishes and fetches", () => {
    assert.equal(level("echo x > notes.txt"), "L2");
    assert.equal(level("echo x > /dev/null"), "L0");
    assert.equal(at("rm -rf dist").why, "deletes files in the project");
    assert.equal(at("rm -rf ../other").why, "deletes outside the project");
    assert.equal(at("rm -rf $DIR").level, "L3");
    assert.equal(at("Remove-Item -Recurse C:\\temp", "PowerShell").level, "L3");
    assert.equal(at("git push origin +main").level, "L3");
    assert.equal(at("npm publish --access public").kind, "publish");
    assert.equal(at("curl https://example.com").kind, "fetch-web");
    assert.equal(at("find . -name x -delete").level, "L2");
    assert.equal(at("npm install left-pad").level, "L2");
  });

  it("writing an agent tool's settings from the shell is L3; reading them is not", () => {
    assert.equal(at("echo '{}' > ~/.claude/settings.json").kind, "change-security-settings");
    assert.equal(at("sed -i s/a/b/ .claude/settings.local.json").kind, "change-security-settings");
    assert.equal(at("cat .claude/settings.json").level, "L0");
  });

  it("classify() uses the shell classifier for Bash and PowerShell", () => {
    const req = { tool: "Bash", input: { command: "git push -f" }, cwd: "/w", home: "/u" };
    assert.equal(classify(req, { shell: classifyShell }).level, "L3");
  });
});
