// Task P6-107, the server half: "Help develop ZenArch". `gh` is always a fake program here: a small script run by Node
// that writes down how it was called. Nothing is ever opened on GitHub.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { halt } from "../src/core/halt.ts";
import { Health } from "../src/core/repair/check.ts";
import { checkContext } from "../src/core/repair/checks.ts";
import { RepairEngine } from "../src/core/repair/engine.ts";
import { recordOutcome } from "../src/core/repair/lessons.ts";
import { REMEDIES } from "../src/core/repair/remedies.ts";
import type { Remedy } from "../src/core/repair/remedies.ts";
import { AutoShare, closeCutSendings, ghProgram } from "../src/core/repair/share-gh.ts";
import type { Gh } from "../src/core/repair/share-gh.ts";
import { answerShare, keepSent, loadShare, MAX_URL, readyToShare, setShareMode, SHARE_DOC, shareUrl } from "../src/core/repair/share.ts";
import { REPOSITORY } from "../src/core/repair/shared-load.ts";
import { checkShared } from "../src/core/repair/shared.ts";
import { requestAction } from "../src/core/request-action.ts";
import { fixedDeny } from "../src/sensors/deny-list.mjs";
import { WRITE_PATHS } from "../src/server/guard.ts";
import { startServer } from "../src/server/http.ts";
import { PHONE_WRITE_PATHS } from "../src/server/phone-listener.ts";
import { SHARE_PATH, shareRoute } from "../src/server/share-route.ts";
import type { ShareView } from "../src/server/share-route.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const HUMAN = { kind: "human" } as const;
const DAY = 86_400_000;
const LINK = `https://github.com/${REPOSITORY}/issues/4242`;

/** Local repairs that differ in their number of steps, so each has its own id. */
const local = (n: number): Remedy => ({ id: `karim-${n}`, symptom: "index-unreadable", cause: "index-damaged", steps: Array<string>(n).fill("index.remove"), origin: "local" });

const FAKE = `import { appendFileSync, existsSync, readFileSync } from "node:fs";
const dir = process.argv[2], args = process.argv.slice(3);
let input = "";
process.stdin.on("data", (c) => (input += c));
process.stdin.on("end", () => {
  appendFileSync(dir + "/calls.jsonl", JSON.stringify({ args, input, token: process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN ?? null, prompt: process.env.GH_PROMPT_DISABLED }) + "\\n");
  const plan = existsSync(dir + "/plan.json") ? JSON.parse(readFileSync(dir + "/plan.json", "utf8")) : {};
  const step = plan[args[0] + " " + args[1]] ?? (args[1] === "create" ? { out: "${LINK}\\n" } : {});
  if (step.hang) return void setTimeout(() => undefined, 60000);
  process.stdout.write(step.out ?? "");
  process.stderr.write("account karim, token gho_secret");
  process.exit(step.code ?? 0);
});
`;

function setup(count = 1, o: { hangMs?: number; command?: string[] } = {}) {
  const base = mkdtempSync(path.join(tmpdir(), "zenarch-share-"));
  dirs.push(base);
  const home = path.join(base, "home");
  mkdirSync(home);
  writeFileSync(path.join(base, "gh.mjs"), FAKE);
  const world = { ahead: 0, get now() { return new Date(Date.now() + this.ahead); } };
  const remedies = Array.from({ length: count }, (_, i) => local(i + 1));
  for (const r of remedies) for (let d = 6; d > 1; d--) recordOutcome(home, r.symptom, r, true, new Date(world.now.getTime() - d * DAY));
  const ctx = checkContext(home, { settingsFile: path.join(home, "none.json") });
  const engine = new RepairEngine(ctx, new Health(ctx), { remedies: [...REMEDIES, ...remedies] });
  const command = o.command ?? [process.execPath, path.join(base, "gh.mjs"), base];
  // Only the call that hangs gets a short limit: on a loaded PC the start of the fake program alone can take seconds.
  const gh: Gh = (args, input) => ghProgram(command, args[1] === "create" ? o.hangMs : undefined)(args, input);
  const auto = new AutoShare(home, () => engine.remedies, gh, () => world.now);
  const calls = () => (existsSync(path.join(base, "calls.jsonl")) ? readFileSync(path.join(base, "calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { args: string[]; input: string; token: string | null; prompt: string }) : []);
  const plan = (p: object) => writeFileSync(path.join(base, "plan.json"), JSON.stringify(p));
  const audit = () => (existsSync(path.join(home, "audit")) ? readdirSync(path.join(home, "audit")).sort().map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("").trim().split("\n").map((l) => JSON.parse(l) as { actor: string; action: string; target?: string; detail?: Record<string, unknown> }) : []);
  const ready = () => readyToShare(home, engine.remedies, world.now);
  return { home, world, engine, auto, calls, plan, audit, ready, remedies };
}

describe("what is offered (P6-107)", () => {
  it("only what this PC learned, as the exact checked file; never the core's own repairs", () => {
    const t = setup();
    const core = REMEDIES.find((r) => r.id === "index-remove")!;
    for (let d = 6; d > 1; d--) recordOutcome(t.home, core.symptom, core, true, new Date(t.world.now.getTime() - d * DAY));
    assert.equal(t.ready().length, 1);
    const [r] = t.ready();
    assert.ok(checkShared(r!.text, r!.path.slice("repairs/".length)).repair);
    assert.ok(!r!.text.includes("karim"));
  });

  it("the form comes filled in; a file too long for an address gives the empty form", () => {
    const [r] = setup().ready();
    const { url, prefilled } = shareUrl(r!.id, r!.text);
    const q = new URL(url);
    assert.ok(prefilled && url.length < MAX_URL);
    assert.deepEqual([q.origin + q.pathname, q.searchParams.get("template"), q.searchParams.get("file")], [`https://github.com/${REPOSITORY}/issues/new`, "shared_repair.yml", r!.text]);
    const long = shareUrl(r!.id, '"'.repeat(3000));
    assert.ok(!long.prefilled && long.url.length < 300);
    assert.ok(existsSync(".github/ISSUE_TEMPLATE/shared_repair.yml") && /id: file/.test(readFileSync(".github/ISSUE_TEMPLATE/shared_repair.yml", "utf8")));
  });
});

describe("Always share (P6-107)", () => {
  it("without that choice gh is never started, and the standing yes is the human's alone", async () => {
    const t = setup();
    await t.auto.tick();
    setShareMode(t.home, HUMAN, "never");
    await t.auto.tick();
    assert.deepEqual(t.calls(), []);
    for (const source of [{ kind: "agent", id: "a" }, { kind: "automation", id: "share" }, { kind: "device", id: "d" }] as const) assert.throws(() => setShareMode(t.home, source, "always"), /only the human/);
    assert.equal(loadShare(t.home).mode, "never");
  });

  it("sends one issue as a list of arguments, after the audit line, with no token of ours, and keeps the file and the link", async () => {
    const t = setup();
    setShareMode(t.home, HUMAN, "always");
    process.env["GH_TOKEN"] = "not-for-gh";
    try {
      await t.auto.tick();
    } finally {
      delete process.env["GH_TOKEN"];
    }
    const [r] = t.ready();
    const calls = t.calls();
    assert.deepEqual(calls.map((c) => c.args.slice(0, 2).join(" ")), ["auth status", "issue list", "issue create"]);
    assert.deepEqual(calls[2]!.args, ["issue", "create", "--repo", `github.com/${REPOSITORY}`, "--title", `[Repair] ${r!.id}`, "--body-file", "-"]);
    assert.ok(calls[2]!.input.includes(r!.text) && !calls[2]!.input.includes("karim"));
    assert.ok(calls.every((c) => c.token === null && c.prompt === "1" && !c.args.includes("--show-token")));
    const sent = loadShare(t.home).sent;
    assert.deepEqual(sent.map((s) => [s.id, s.how, s.state, s.link, s.text, s.seen]), [[r!.id, "gh", "sent", LINK, r!.text, false]]);
    const lines = t.audit().filter((e) => e.target === REPOSITORY || e.action === "repair.share.result");
    assert.deepEqual(lines.map((e) => [e.actor, e.action]), [["automation:share", "action.allow"], ["automation:share", "repair.share.result"]]);
    assert.equal(lines[0]!.detail!["rule"], "share-always");
    assert.ok(!JSON.stringify(t.audit()).includes("gho_secret") && !JSON.stringify(sent).includes("gho_secret"), "what gh says about the account is never kept");
    await t.auto.tick();
    assert.equal(t.calls().length, 3, "once is once");
  });

  it("with no gh, or nobody signed in, the question stays and there is no other way out", async () => {
    const none = setup(1, { command: [path.join(tmpdir(), "no-such-program-zenarch")] });
    setShareMode(none.home, HUMAN, "always");
    await none.auto.tick();
    assert.equal(none.auto.fallback, "no-gh");
    const out = setup();
    out.plan({ "auth status": { code: 1 } });
    setShareMode(out.home, HUMAN, "always");
    await out.auto.tick();
    assert.equal(out.auto.fallback, "not-signed-in");
    assert.deepEqual(out.calls().map((c) => c.args[0]), ["auth"]);
    for (const t of [none, out]) assert.deepEqual(loadShare(t.home).sent, []);
  });

  it("at most three in a week; the fourth goes when the week is over", async () => {
    const t = setup(4);
    setShareMode(t.home, HUMAN, "always");
    await t.auto.tick();
    assert.equal(loadShare(t.home).sent.length, 3);
    assert.equal(t.auto.fallback, "limit");
    t.world.ahead = 7 * DAY + 1000;
    await t.auto.tick();
    assert.deepEqual([loadShare(t.home).sent.length, t.auto.fallback], [4, null]);
  });

  it("the stop, a rule of the human, damaged settings and a damaged record each stop it", async () => {
    const stopped = setup();
    setShareMode(stopped.home, HUMAN, "always");
    halt(stopped.home, HUMAN);
    const denied = setup();
    setShareMode(denied.home, HUMAN, "always");
    saveAutonomy(denied.home, HUMAN, [{ kind: "publish", decision: "deny" }]);
    const asks = setup();
    setShareMode(asks.home, HUMAN, "always");
    saveAutonomy(asks.home, HUMAN, [{ agent: "share", kind: "publish", decision: "ask" }]);
    const damaged = setup();
    setShareMode(damaged.home, HUMAN, "always");
    writeFileSync(path.join(damaged.home, "control", "approvals.json"), "{");
    const record = setup();
    setShareMode(record.home, HUMAN, "always");
    writeFileSync(path.join(record.home, "control", `${SHARE_DOC}.json`), '{"v":1,"mode":"always"}');
    for (const [name, t] of Object.entries({ stopped, denied, asks, damaged, record })) {
      await t.auto.tick();
      assert.ok(!t.calls().some((c) => c.args[0] === "issue"), name);
    }
    assert.deepEqual([denied.auto.fallback, asks.auto.fallback], ["rule", "rule"]);
    const lines = asks.audit().length;
    await asks.auto.tick();
    assert.deepEqual([asks.audit().length, asks.auto.fallback], [lines, "rule"], "said once, not every ten minutes");
    assert.throws(() => setShareMode(stopped.home, HUMAN, "always"), /stopped/);
    setShareMode(stopped.home, HUMAN, "never"); // turning it off always works
  });

  it("only the human and ZenArch's own sharing may ask for it, to this repository only, and the standing yes covers nothing else", async () => {
    const t = setup();
    setShareMode(t.home, HUMAN, "always");
    const params = { id: t.ready()[0]!.id, sha256: "0".repeat(64) };
    const ask = async (source: object, target: string = REPOSITORY, p: object = params) => (await requestAction({ kind: "repair.share", target, params: p, source }, { home: t.home, handlers: { "repair.share": () => "ran" } })).outcome;
    assert.equal(await ask({ kind: "automation", id: "share" }), "done");
    assert.equal(await ask(HUMAN), "done");
    for (const source of [{ kind: "agent", id: "share" }, { kind: "automation", id: "repair" }, { kind: "device", id: "share" }]) assert.equal(await ask(source), "refused");
    assert.equal(await ask({ kind: "automation", id: "share" }, "someone/else"), "refused");
    assert.equal(await ask({ kind: "automation", id: "share" }, REPOSITORY, { ...params, text: "x" }), "refused");
    setShareMode(t.home, HUMAN, "ask");
    assert.equal(await ask({ kind: "automation", id: "share" }), "asks", "the yes ends with the choice");
  });

  it("an issue that is there already is found, not opened twice", async () => {
    const t = setup();
    t.plan({ "issue list": { out: `${LINK}\n` } });
    setShareMode(t.home, HUMAN, "always");
    await t.auto.tick();
    assert.deepEqual(loadShare(t.home).sent.map((s) => [s.state, s.link]), [["found", LINK]]);
    assert.ok(!t.calls().some((c) => c.args[1] === "create"));
  });

  it("a failed sending comes back as a question and is never repeated alone; a lost one is said to be unknown", async () => {
    const failed = setup();
    failed.plan({ "issue create": { code: 1, out: "https://evil.example/issues/1" } });
    setShareMode(failed.home, HUMAN, "always");
    await failed.auto.tick();
    await failed.auto.tick();
    assert.deepEqual(loadShare(failed.home).sent.map((s) => [s.state, s.link]), [["failed", null]]);
    assert.equal(failed.calls().filter((c) => c.args[1] === "create").length, 1);
    const lost = setup(1, { hangMs: 1500 });
    lost.plan({ "issue create": { hang: true } });
    setShareMode(lost.home, HUMAN, "always");
    await lost.auto.tick();
    assert.deepEqual(loadShare(lost.home).sent.map((s) => s.state), ["unknown"]);
    const cut = setup();
    const [r] = cut.ready();
    setShareMode(cut.home, HUMAN, "always");
    keepSent(cut.home, { id: r!.id, at: new Date().toISOString(), how: "gh", state: "sending", link: null, text: r!.text, seen: false });
    closeCutSendings(cut.home);
    await cut.auto.tick();
    assert.deepEqual([loadShare(cut.home).sent.map((s) => s.state), cut.calls()], [["unknown"], []]);
  });

  it("Not now and Never hold for Always too", async () => {
    const t = setup(2);
    const [a, b] = t.ready();
    answerShare(t.home, HUMAN, a!.id, "never");
    answerShare(t.home, HUMAN, b!.id, "later");
    setShareMode(t.home, HUMAN, "always");
    await t.auto.tick();
    assert.deepEqual(t.calls(), []);
  });
});

describe("the share route (P6-107)", () => {
  it("shows the exact file, opens the form, puts off, refuses, asks again and changes the mode; each change is audited", async () => {
    const t = setup(2);
    const s = await startServer({ home: t.home, port: 0, token: "tok", routes: [shareRoute(t.home, t.engine, t.auto, () => new Date())] });
    const origin = `http://127.0.0.1:${s.port}`;
    const headers = { "x-zenarch-token": "tok", origin, "sec-fetch-site": "same-origin", "content-type": "application/json" };
    const get = async () => (await (await fetch(origin + SHARE_PATH, { headers })).json()) as ShareView;
    const post = async (body: object) => {
      const res = await fetch(origin + SHARE_PATH, { method: "POST", headers, body: JSON.stringify(body) });
      return { status: res.status, body: (await res.json()) as { url?: string; prefilled?: boolean; text?: string; error?: string; share?: ShareView } };
    };
    try {
      const v = await get();
      assert.deepEqual(Object.keys(v), ["mode", "damaged", "asking", "waits", "maxAWeek", "ready", "never", "sent"]);
      assert.deepEqual([v.mode, v.asking, v.ready.length, v.sent], ["ask", true, 2, []]);
      assert.deepEqual(Object.keys(v.ready[0]!), ["id", "path", "title", "reason", "text"]);
      const [a, b] = v.ready as [ShareView["ready"][number], ShareView["ready"][number]];

      assert.equal((await post({ op: "open", id: a.id, title: "see https://x.y" })).status, 400);
      assert.equal((await post({ op: "open", id: "index-unreadable-00000000" })).status, 404);
      const open = await post({ op: "open", id: a.id, title: "The index comes back" });
      assert.deepEqual([open.status, open.body.prefilled], [200, true]);
      assert.equal(new URL(open.body.url!).searchParams.get("file"), open.body.text);
      assert.ok(open.body.text!.includes("The index comes back"));
      assert.deepEqual(open.body.share!.sent.map((x) => [x.how, x.state, x.link]), [["browser", "opened", null]], "only the human knows whether they pressed the button");
      assert.deepEqual(open.body.share!.ready.map((r) => r.id), [b.id]);

      assert.deepEqual((await post({ op: "later", id: b.id })).body.share!.ready, []);
      assert.deepEqual((await post({ op: "again", id: b.id })).body.share!.ready.length, 1);
      assert.deepEqual((await post({ op: "never", id: b.id })).body.share!.never, [b.id]);
      assert.equal((await post({ op: "mode", mode: "always" })).status, 400, "not confirmed");
      assert.equal((await post({ op: "mode", mode: "sometimes", confirm: true })).status, 400);
      assert.equal((await post({ op: "mode", mode: "never", confirm: true })).body.share!.mode, "never");
      assert.equal((await post({ op: "nothing", id: b.id })).status, 400);
      assert.equal((await fetch(origin + SHARE_PATH, { method: "POST", headers: { ...headers, origin: "http://evil.example" }, body: "{}" })).status, 403);
      assert.deepEqual(t.audit().map((e) => e.action), ["action.allow", "repair.share.answer", "repair.share.answer", "repair.share.answer", "repair.share.mode"]);

      halt(t.home, HUMAN);
      assert.equal((await post({ op: "open", id: a.id })).status, 403);
      assert.equal((await post({ op: "mode", mode: "always", confirm: true })).status, 409);
      writeFileSync(path.join(t.home, "control", `${SHARE_DOC}.json`), "{");
      assert.deepEqual([(await get()).damaged, (await get()).ready], [true, []]);
      assert.deepEqual(t.calls(), [], "the route itself never starts gh without Always");
    } finally {
      await s.close();
    }
  });

  it("is for the human at the PC: on the write list, not on the phone, refused to an agent (D3)", () => {
    assert.ok(WRITE_PATHS.includes(SHARE_PATH) && !PHONE_WRITE_PATHS.includes(SHARE_PATH));
    assert.equal(fixedDeny({ source: "agent", tool: "Bash", input: { command: `curl -X POST http://127.0.0.1:3700${SHARE_PATH}` } } as never)?.id, "D3");
  });
});
