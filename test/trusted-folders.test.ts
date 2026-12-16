// Task P4-062: the human's trusted projects reach the hooks of real sessions, as absolute folder paths, and
// trust loosens one thing only: an L1 edit inside the session's folder.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { engineAnswer } from "../src/sensors/decide.mjs";
import { evaluate, type PolicyRequest, type PolicySettings } from "../src/sensors/policy-engine.mjs";
import { loadPolicySettings } from "../src/sensors/policy-settings.mjs";
import { RUNS_LATER } from "../src/sensors/runs-later.mjs";
import { decide } from "../src/sensors/policy.mjs";
import { folderProblem, isTrustedFolder, sessionTrusted } from "../src/sensors/trusted-folders.mjs";

const dirs: string[] = [];
const tempHome = (docs: Record<string, unknown> = {}) => {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-trusted-"));
  dirs.push(dir);
  mkdirSync(path.join(dir, "control"));
  for (const [name, value] of Object.entries(docs)) writeFileSync(path.join(dir, "control", `${name}.json`), typeof value === "string" ? value : JSON.stringify(value));
  return dir;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const places = { home: "/u", data: "/u/.zenarch" };
const win = { home: "C:\\Users\\u", data: "C:\\Users\\u\\.zenarch" };
const trust = (...trustedProjects: unknown[]) => ({ v: 1, rules: [], trustedProjects });
const request = (over: object = {}, tool_input: object = { file_path: "/w/site/a.ts" }) =>
  JSON.stringify({ session_id: "s1", cwd: "/w/site", hook_event_name: "PermissionRequest", permission_mode: "default", tool_name: "Edit", tool_input, ...over });
const behavior = (text: string, home: string) => engineAnswer(text, home, "/u")?.output.hookSpecificOutput.decision.behavior;

describe("which folders match (P4-062)", () => {
  it("the folder itself or inside it, on a path boundary", () => {
    const yes = ["/w/site", "/w/site/", "/w/site/sub/deep", "/w/x/../site"];
    const no = ["/w", "/w/site2", "/w/site/../other", "/w/sit", "/x/w/site", "site", "", undefined, '/w/site"', "/w/site ", "/w/site\\evil", "//w/site"];
    for (const cwd of yes) assert.equal(isTrustedFolder(["/w/site"], cwd, places), true, String(cwd));
    for (const cwd of no) assert.equal(isTrustedFolder(["/w/site/"], cwd, places), false, String(cwd));
    assert.equal(isTrustedFolder(["/w/Site"], "/w/site", places), false, "case counts outside Windows");
  });

  it("Windows paths: no case, either slash, a trailing separator and `..`", () => {
    for (const cwd of ["D:\\Work\\Site", "d:/work/site/", "D:\\work\\x\\..\\SITE\\src"]) assert.equal(isTrustedFolder(["D:\\Work\\Site\\"], cwd, win), true, cwd);
    for (const cwd of ["D:\\Work\\Site-2", "E:\\Work\\Site", "D:Work\\Site", "\\\\pc\\Work\\Site", "D:\\Work\\Site\\..\\Other"]) assert.equal(isTrustedFolder(["D:\\Work\\Site"], cwd, win), false, cwd);
  });

  it("a bare name never matches: any clone with the same folder name would be trusted", () => {
    for (const name of ["site", "./site", "w/site"]) assert.equal(isTrustedFolder([name], "/w/site", places), false, name);
  });

  it("a drive, the home folder, what holds it and the tools' own folders are never trusted, even when the file says so", () => {
    for (const f of ["/", "/u", "/u/", "/w/../u", "~", "/u/.zenarch", "/u/.zenarch/plugins", "/u/.claude/skills", 5, null]) {
      assert.notEqual(folderProblem(f, places), undefined, String(f));
      assert.equal(isTrustedFolder([f], "/u/.claude/skills", places), false, String(f));
    }
    for (const f of ["C:\\", "D:/", "D:", "C:\\Users", "c:\\users\\U", "\\\\pc\\share"]) assert.notEqual(folderProblem(f, win), undefined, f);
    assert.equal(folderProblem("C:\\Users\\u\\code", win), undefined);
  });
});

describe("the hooks read the trusted list (P4-062)", () => {
  it("an edit inside a trusted folder is allowed with no card; a name, another folder or plan mode still asks", () => {
    const home = tempHome({ autonomy: trust("/w/site") });
    assert.equal(behavior(request(), home), "allow");
    assert.equal(behavior(request({ cwd: "/w/site/sub" }, { file_path: "b.ts" }), home), "allow");
    assert.equal(behavior(request({ cwd: "/w/other" }, { file_path: "b.ts" }), home), undefined);
    assert.equal(behavior(request({ permission_mode: "plan" }), home), undefined, "plan mode asks for no change at all");
    assert.equal(sessionTrusted(["/w/site"], { cwd: "/w/site", permission_mode: "plan" }, places), false);
    assert.equal(behavior(request(), tempHome({ autonomy: trust("site") })), undefined, "a name");
    assert.equal(behavior(request(), tempHome()), undefined, "no list");
  });

  it("the real hook process answers allow", () => {
    const home = tempHome({ autonomy: trust("/w/site") });
    const r = spawnSync(process.execPath, [path.resolve("src/sensors/decide.mjs")], { input: request(), env: { ...process.env, ZENARCH_HOME: home, ZENARCH_DECIDE_WAIT_MS: "300" }, encoding: "utf8" });
    assert.equal(r.status, 0);
    assert.deepEqual(JSON.parse(r.stdout), { hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } } });
  });

  it("a damaged document or list trusts nothing, and the rules beside a damaged list still hold", () => {
    for (const bad of ["{ not json", { v: 2, rules: [], trustedProjects: ["/w/site"] }, { v: 1, trustedProjects: ["/w/site"] }, trust("/w/site", 5), { v: 1, rules: [], trustedProjects: "/w/site" }]) {
      const home = tempHome({ autonomy: bad });
      const got = loadPolicySettings(home);
      assert.deepEqual([got.trusted, got.damaged], [[], ["autonomy"]], JSON.stringify(bad));
      assert.equal(behavior(request(), home), undefined);
    }
    const rules = [{ kind: "edit-project-files", decision: "deny" }];
    assert.equal(behavior(request(), tempHome({ autonomy: { v: 1, rules, trustedProjects: 5 } })), "deny");
  });
});

describe("trust never loosens anything else (P4-062)", () => {
  const home = (docs: Record<string, unknown> = {}) => tempHome({ autonomy: trust("/w/site"), ...docs });

  it("the fixed deny list", () => {
    assert.equal(behavior(request({}, { file_path: "/u/.claude/.credentials.json" }), home()), "deny");
    assert.equal(behavior(request({ tool_name: "Bash" }, { command: "curl -X POST http://127.0.0.1:3700/api/autonomy/trusted" }), home()), "deny", "an agent cannot trust a folder by itself");
    const data = home();
    assert.equal(behavior(request({}, { file_path: path.join(data, "control", "autonomy.json") }), data), "deny");
  });

  it("the emergency stop", () => assert.equal(behavior(request(), home({ halt: { v: 1, halted: true } })), "deny"));

  it("the personal deny list, and a damaged one means the card", () => {
    assert.equal(behavior(request(), home({ deny: { v: 1, entries: [{ text: "a.ts" }] } })), "deny");
    assert.equal(behavior(request(), home({ deny: "{" })), undefined);
  });

  it("an autonomy rule that denies or asks", () => {
    const rule = (decision: string) => home({ autonomy: { ...trust("/w/site"), rules: [{ project: "site", kind: "edit-project-files", decision }] } });
    assert.equal(behavior(request(), rule("deny")), "deny");
    assert.equal(behavior(request(), rule("ask")), undefined);
  });

  it("the L3 settings files inside the trusted folder, in both hooks", () => {
    const file = { file_path: "/w/site/.claude/settings.json" };
    const data = home({ policy: { v: 1, state: "on", godmode: true } });
    assert.equal(behavior(request({}, file), data), undefined, "the card");
    const pre = decide(request({ hook_event_name: "PreToolUse" }, file), { data, home: "/u" });
    assert.equal(pre.output?.hookSpecificOutput.permissionDecision, "ask");
  });

  it("a file that another program runs or loads later, at any depth and in any spelling (P4-065)", () => {
    const asks = [".git/hooks/pre-commit", ".git/config", ".git", "packages/a/.git/hooks/x", ".claude/hooks/x.sh", ".claude/commands/a.md", ".mcp.json", "sub/.mcp.json", ".husky/pre-push",
      ".vscode/tasks.json", ".vscode/settings.json", ".envrc", "sub/.envrc", ".gemini/commands/a.toml", ".codex/hooks.json", ".cursor/mcp.json", "sub/.Cursor/rules/a.md", ".idea/workspace.xml", ".idea/runConfigurations/a.xml",
      "src/../.git/config", "./.git//hooks/x", ".git\\hooks\\x", "src\\..\\.ENVRC", ".GIT/hooks/x", ".git./hooks/x", ".git /hooks/x", ".git::$INDEX_ALLOCATION/hooks/x", ".mcp.json:$DATA", "GIT~1/hooks/x", "CLAUDE~1/hooks/x", ".g\u200cit/config"];
    const allowed = ["src/a.ts", "git/hooks/x", ".github/workflows/a.yml", ".gitignore", ".gitattributes", "docs/.git.md", "my.envrc", "claude/a.ts", "cursor/a.ts", "src/idea/a.ts", "mcp.json", "package.json", "scripts/build.sh"];
    const data = home();
    for (const p of asks) assert.equal(behavior(request({}, { file_path: p }), data), undefined, p);
    for (const p of allowed) assert.equal(behavior(request({}, { file_path: p }), data), "allow", p);
    assert.equal(behavior(request({ cwd: "/w/site/.git/hooks" }, { file_path: "pre-commit" }), data), undefined, "also from inside the folder");
    assert.equal(behavior(request({ tool_name: "NotebookEdit" }, { notebook_path: ".claude/a.ipynb" }), data), undefined);
    for (const e of RUNS_LATER) assert.ok(e.why.length > 10, e.name);
  });

  it("on Windows paths too", () => {
    const data = tempHome({ autonomy: trust("D:\\Work\\Site") });
    const edit = (file_path: string) => engineAnswer(request({ cwd: "D:\\Work\\Site" }, { file_path }), data, "C:\\Users\\u")?.output.hookSpecificOutput.decision.behavior;
    assert.equal(edit("D:\\Work\\Site\\src\\a.ts"), "allow");
    for (const p of ["d:/work/site/.Git/Hooks/x", "D:\\Work\\Site\\src\\..\\.VSCode\\Tasks.json", ".ENVRC"]) assert.equal(edit(p), undefined, p);
  });

  it("an autonomy rule the human wrote for edits still decides by itself", () => {
    const rule = home({ autonomy: { ...trust("/w/site"), rules: [{ project: "site", kind: "edit-project-files", decision: "allow" }] } });
    assert.equal(behavior(request({}, { file_path: ".git/config" }), rule), "allow");
  });

  const read: PolicyRequest = { source: "agent", agent: "session:s1", project: "site", trusted: true, mode: "normal", tool: "Read", input: { file_path: "a" }, cwd: "/w/site", home: "/u" };

  // The stop budgets come with P4-041; this test starts to count as soon as the engine knows them.
  const stops = { stops: { "session:s1": "over budget" } } as PolicySettings;
  const known = evaluate(read, stops).decision === "deny";
  it("a stop budget", { skip: known ? false : "the engine has no stop budget yet (P4-041)" }, () => {
    assert.equal(evaluate({ ...read, tool: "Edit" }, stops).decision, "deny");
  });

  it("over many requests, the only difference trust makes is an L1 edit that asked and is now allowed", () => {
    const inputs: [string, object][] = [["Read", { file_path: "a" }], ["Edit", { file_path: "a.ts" }], ["Write", { file_path: "../b" }], ["Edit", {}], ["NotebookEdit", { notebook_path: "n.ipynb" }],
      ["Write", { file_path: "/w/site/.claude/settings.local.json" }], ["Bash", { command: "npm test" }], ["Bash", { command: "echo x > a.ts" }], ["Bash", { command: "git push --force" }], ["Bash", { command: "rm -rf ~" }],
      ["WebFetch", { url: "https://example.com" }], ["mcp__x__y", {}], ["Unknown", {}]];
    const settings: PolicySettings[] = [{}, { halted: true }, { deny: [{ text: "a" }] }, { spend: ["Edit"] },
      ...(["allow", "ask", "deny"] as const).map((decision): PolicySettings => ({ autonomy: [{ kind: "edit-project-files", decision }] }))];
    let changed = 0;
    for (const mode of ["normal", "godmode"] as const) for (const s of settings) for (const [tool, input] of inputs) {
      const ask = (trusted: boolean) => evaluate({ ...read, mode, tool, input, trusted }, s);
      const [plain, trusted] = [ask(false), ask(true)];
      if (plain.decision === trusted.decision) continue;
      changed++;
      assert.deepEqual([plain.decision, trusted.decision, trusted.level, trusted.kind, mode], ["ask", "allow", "L1", "edit-project-files", "normal"], `${tool} ${JSON.stringify(input)}`);
    }
    assert.ok(changed > 0);
  });
});
