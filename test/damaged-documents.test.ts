// Task P4-064: a control document that is there but is not valid JSON is damaged, not empty. A read says so, a
// save refuses, and the file keeps every byte.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { addApproval, readApprovals } from "../src/core/approvals-store.ts";
import { readAutonomy, saveAutonomy, saveTrustedProjects } from "../src/core/autonomy-store.ts";
import { setBotsLead } from "../src/core/bots-lead.ts";
import { addBot, listBots } from "../src/core/bots.ts";
import { startBudgetStops } from "../src/core/budget-stop.ts";
import { readBudgets, saveBudgets } from "../src/core/budget-store.ts";
import { changeHosts } from "../src/core/computer.ts";
import { addConnection, listConnections } from "../src/core/connections.ts";
import { DamagedDocument, readDoc, writeDoc } from "../src/core/control.ts";
import { addDeny, readDeny } from "../src/core/deny-store.ts";
import { changeDeviceActions } from "../src/core/device-control.ts";
import { forwardToBotsLead } from "../src/core/channel-forward.ts";
import { readHalt, resume } from "../src/core/halt.ts";
import { readLeads, setLeadMark } from "../src/core/leads.ts";
import { readLeadCap, setLeadCap } from "../src/core/limits.ts";
import { readPhoneSettings } from "../src/core/phone.ts";
import { savePolicy } from "../src/core/policy-store.ts";
import { ensureWatchStart } from "../src/core/policy-watch.ts";
import { readQuiet, setQuiet } from "../src/core/quiet-hours.ts";
import { setReview } from "../src/core/review.ts";
import { startSecretsAudit } from "../src/core/secrets-audit.ts";
import { agentsRoute, registerView } from "../src/server/agents-route.ts";
import { attentionRoute } from "../src/server/attention-route.ts";
import { undoView } from "../src/server/connect-claude-undo.ts";
import { startServer } from "../src/server/http.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const HUMAN = { kind: "human" } as const;
const HALF = '{"v":1,"rules":[{"kind":"spend","decision":"deny"}';
const file = (home: string, doc: string) => path.join(home, "control", `${doc}.json`);
const damaged = (doc: string, text = HALF) => {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-damaged-"));
  dirs.push(home);
  mkdirSync(path.join(home, "control"));
  writeFileSync(file(home, doc), text);
  return home;
};
const audit = (home: string) => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

describe("damaged control documents (P4-064)", () => {
  it("missing is not set; cut, empty or not one object is damaged, for the reader and the writer", () => {
    const home = damaged("other");
    assert.equal(readDoc(home, "limits"), undefined);
    writeDoc(home, "limits", { v: 1 });
    assert.deepEqual(readDoc(home, "limits"), { v: 1 });
    for (const text of [HALF, "", "\0\0\0", "null", "[]", "5", '"x"']) {
      const h = damaged("limits", text);
      assert.throws(() => readDoc(h, "limits"), (e) => e instanceof DamagedDocument && /^control\/limits\.json is damaged/.test(e.message), JSON.stringify(text));
      assert.throws(() => writeDoc(h, "limits", { v: 1 }), DamagedDocument);
      assert.equal(readFileSync(file(h, "limits"), "utf8"), text);
      assert.deepEqual(readdirSync(path.join(h, "control")), ["limits.json"], "no temp file is left");
    }
  });

  it("every save refuses with the reason and leaves the file as it is", () => {
    const saves: [string, (home: string) => unknown][] = [
      ["autonomy", (h) => saveAutonomy(h, HUMAN, [])],
      ["autonomy", (h) => saveTrustedProjects(h, HUMAN, ["site"])],
      ["deny", (h) => addDeny(h, HUMAN, { text: "x" })],
      ["approvals", (h) => addApproval(h, HUMAN, { tool: "Bash", input: { command: "npm test" }, cwd: "/w/site" })],
      ["policy", (h) => savePolicy(h, HUMAN, { godmode: false })],
      ["policy", (h) => ensureWatchStart(h)],
      ["policy", (h) => resume(h, HUMAN)],
      ["halt", (h) => resume(h, HUMAN)],
      ["bots", (h) => addBot(h, HUMAN, { profile: 1, id: "a", name: "A", channel: "none", owner: "human", capabilities: [], autonomy: "ask", ceiling: "L0" })],
      ["bots-lead", (h) => setBotsLead(h, HUMAN, undefined)],
      ["budgets", (h) => saveBudgets(h, HUMAN, [])],
      ["leads", (h) => setLeadMark(h, HUMAN, "session:a", true)],
      ["limits", (h) => setLeadCap(h, HUMAN, 3)],
      ["quiet-hours", (h) => setQuiet(h, HUMAN, readQuiet(damaged("other")))],
      ["connections", (h) => addConnection(h, HUMAN, { name: "CI", kind: "webhook" })],
      ["review", (h) => setReview(h, HUMAN, { on: true })],
      ["computer", (h) => changeHosts(h, HUMAN, { op: "add", list: "payments", host: "bank.example" })],
      ["devices", (h) => changeDeviceActions(h, HUMAN, { op: "on", kind: "light" })],
    ];
    for (const [doc, save] of saves) {
      const home = damaged(doc);
      assert.throws(() => save(home), DamagedDocument, doc);
      assert.equal(readFileSync(file(home, doc), "utf8"), HALF, doc);
    }
  });

  it("every read says damaged, never an empty list or a default", () => {
    const reads: [string, (home: string) => unknown][] = [
      ["autonomy", readAutonomy], ["deny", readDeny], ["approvals", readApprovals], ["bots", listBots], ["leads", readLeads], ["limits", readLeadCap],
      ["budgets", readBudgets], ["quiet-hours", readQuiet], ["phone", readPhoneSettings], ["connections", listConnections],
    ];
    for (const [doc, read] of reads) assert.throws(() => read(damaged(doc)), DamagedDocument, doc);
  });

  it("a damaged stop file counts as stopped, says so, and Resume changes nothing", () => {
    const home = damaged("halt");
    assert.deepEqual(readHalt(home), { halted: true, damaged: true });
    assert.throws(() => resume(home, HUMAN), DamagedDocument);
    assert.equal(readHalt(home).halted, true);
  });

  it("with a damaged policy, Resume refuses before it resumes", () => {
    const home = damaged("policy");
    writeFileSync(file(home, "halt"), JSON.stringify({ v: 1, halted: true }));
    assert.throws(() => resume(home, HUMAN), DamagedDocument);
    assert.equal(readHalt(home).halted, true, "still stopped");
  });

  it("the register, the undo, the chat forward and the secrets audit go on and name the damaged file", () => {
    const home = damaged("bots");
    writeFileSync(file(home, "leads"), HALF);
    assert.deepEqual(registerView(home).damaged, ["bots", "leads"]);
    assert.equal(registerView(damaged("other")).damaged, undefined);

    const undo = undoView(damaged("claude-connect"), "unused");
    assert.ok(!undo.available && /damaged/.test(undo.reason));

    const bots = damaged("bots-lead");
    const message = { text: "hi", chatId: "1", chat: { id: "c", name: "n", channel: "telegram" } } as unknown as Parameters<typeof forwardToBotsLead>[1];
    assert.equal(forwardToBotsLead(bots, message), "off");
    assert.match(audit(bots), /"action":"bots-lead\.damaged"/);

    const seen: string[] = [];
    startSecretsAudit(damaged("secrets-audited"), (e) => seen.push(e.action)).stop();
    for (const doc of ["budgets", "budget-stops"]) startBudgetStops(damaged(doc), (e) => seen.push(e.action)).stop();
    assert.deepEqual(seen, ["secrets.audit-stopped", "budget.check-stopped", "budget.check-stopped"]);
  });

  it("a route with no handling of its own answers 500 with the reason, and no path outside control/", async () => {
    const home = damaged("limits");
    writeFileSync(file(home, "quiet-hours"), HALF);
    const s = await startServer({ home, port: 0, token: "tok", routes: [agentsRoute(home), attentionRoute(home)] });
    try {
      for (const [url, doc] of [["/api/agents/limits", "limits"], ["/api/attention/quiet", "quiet-hours"]] as const) {
        const res = await fetch(`http://127.0.0.1:${s.port}${url}`, { headers: { "x-zenarch-token": "tok" } });
        assert.equal(res.status, 500);
        const { error } = (await res.json()) as { error: string };
        assert.ok(error.startsWith(`control/${doc}.json is damaged`), error);
        assert.ok(!error.includes(home));
      }
    } finally {
      await s.close();
    }
  });
});
