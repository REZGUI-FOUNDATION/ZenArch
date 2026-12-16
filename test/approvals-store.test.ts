// P2-113: "always allow" for the same command in the same project, never for L3, human source only.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { addApproval, readApprovals, removeApproval } from "../src/core/approvals-store.ts";
import { decisionsRoute } from "../src/server/decisions-route.ts";
import { startServer } from "../src/server/http.ts";
import { pendingRequest } from "../src/sensors/decide.mjs";
import { evaluate } from "../src/sensors/policy-engine.mjs";
import { loadPolicySettings } from "../src/sensors/policy-settings.mjs";
import { canAlways } from "../ui/src/lib/decisions.ts";

const human = { kind: "human", id: "board" } as const;
const cwd = "/u/work/app";
const home = () => mkdtempSync(path.join(tmpdir(), "zen-approvals-"));
const audit = (h: string) => (existsSync(path.join(h, "audit")) ? readdirSync(path.join(h, "audit")).map((f) => readFileSync(path.join(h, "audit", f), "utf8")).join("") : "");
const npmTest = { tool: "Bash", input: { command: "npm run e2e" }, cwd };

describe("remembered approvals (P2-113)", () => {
  it("the human saves one; it allows only the same command in the same project, in normal mode", () => {
    const h = home();
    const a = addApproval(h, human, npmTest, new Date(), "/u");
    assert.equal(addApproval(h, human, npmTest, new Date(), "/u").id, a.id, "saved once");
    const { settings } = loadPolicySettings(h);
    const ask = (extra: object) => evaluate({ tool: "Bash", input: { command: "npm run e2e" }, cwd, home: "/u", data: h, mode: "normal", project: "app", ...extra }, settings);
    assert.deepEqual([ask({}).decision, ask({}).rule], ["allow", `approval:${a.id}`]);
    assert.equal(ask({ project: "other" }).decision, "ask");
    assert.equal(a.project, "app", "the project as the policy hook names it");
    assert.equal(ask({ input: { command: "npm run e2e -- --all" } }).decision, "ask");
    assert.equal(ask({ mode: "godmode" }).rule, "mode:godmode", "godmode keeps its own rules");
    assert.ok(!audit(h).includes("npm run"), "the command stays out of the audit log");
    assert.deepEqual(removeApproval(h, human, a.id), []);
    assert.equal((audit(h).match(/"policy.change"/g) ?? []).length, 2);
  });

  it("is never saved for L3 or L4, without a project or a command, or by another source", () => {
    const h = home();
    assert.throws(() => addApproval(h, human, { ...npmTest, input: { command: "git push --force" } }, new Date(), "/u"), /never offered for L3/);
    assert.throws(() => addApproval(h, human, { ...npmTest, input: { command: "rm -rf ~" } }, new Date(), "/u"), /never offered for L4/);
    assert.throws(() => addApproval(h, human, { ...npmTest, cwd: undefined }), /no project/);
    assert.throws(() => addApproval(h, human, { tool: "Bash", input: null, cwd }), /no command/);
    for (const kind of ["agent", "automation", "device"] as const) assert.throws(() => addApproval(h, { kind }, npmTest), /only the human/);
    assert.throws(() => removeApproval(h, { kind: "agent" }, "ap-00000000"), /only the human/);
    assert.deepEqual(readApprovals(h), []);
    assert.equal((audit(h).match(/"policy.refused"/g) ?? []).length, 4);
  });

  it("the card offers it below L3 with a project only", () => {
    const d = { id: "a", ts: "t", expires: "e", tool: "Bash", input: "ls", cwd };
    assert.equal(canAlways({ ...d, risk: "L2" }), true);
    assert.equal(canAlways({ ...d, risk: "L3" }), false);
    assert.equal(canAlways({ ...d }), false, "no level known");
    assert.equal(canAlways({ id: "a", ts: "t", expires: "e", tool: "Bash", input: "ls", risk: "L0" }), false);
  });
});

describe("answer route with always (P2-113)", () => {
  const ID = "11111111-1111-4111-8111-111111111111";
  async function answer(h: string, command: string, body: object): Promise<number> {
    mkdirSync(path.join(h, "decisions", "pending"), { recursive: true });
    const hook = JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "s1", cwd, tool_name: "Bash", tool_input: { command } });
    writeFileSync(path.join(h, "decisions", "pending", `${ID}.json`), JSON.stringify(pendingRequest(hook, ID, new Date(), 60_000)));
    const s = await startServer({ home: h, port: 0, token: "tok", routes: [decisionsRoute(h)] });
    try {
      const res = await fetch(`http://127.0.0.1:${s.port}/api/decisions/answer`, { method: "POST", headers: { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" }, body: JSON.stringify({ id: ID, ...body }) });
      return res.status;
    } finally {
      await s.close();
    }
  }
  const answered = (h: string) => existsSync(path.join(h, "decisions", "answers", `${ID}.json`));

  it("allow + always saves the approval and answers", async () => {
    const h = home();
    assert.equal(await answer(h, "npm run e2e", { behavior: "allow", always: true }), 200);
    assert.equal(answered(h), true);
    assert.equal(readApprovals(h)[0]?.command, "npm run e2e");
    assert.match(audit(h), /"always":true/);
  });

  it("an L3 request with always is refused and nothing is answered or saved", async () => {
    const h = home();
    assert.equal(await answer(h, "git push --force", { behavior: "allow", always: true }), 400);
    assert.equal(answered(h), false);
    assert.deepEqual(readApprovals(h), []);
    assert.equal(await answer(home(), "ls", { behavior: "deny", always: true }), 400);
  });
});
