import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import type { AutonomyRule } from "../src/core/autonomy.ts";
import { withBotLimits } from "../src/core/bot-limits.ts";
import type { BotProfile } from "../src/core/bot-profile.ts";
import { addBot, removeBot } from "../src/core/bots.ts";
import { requestAction } from "../src/core/request-action.ts";
import { readTasks } from "../src/core/tasks.ts";
import type { Classified } from "../src/sensors/risk.mjs";

const human = { kind: "human" } as const;
const bot = { kind: "agent", id: "bot:notes" } as const;
const at = new Date("2026-12-16T10:00:00Z");
const allowAll: AutonomyRule[] = [{ agent: "bot:notes", kind: "call-mcp-tool", decision: "allow" }];
const profile: BotProfile = { profile: 1, id: "notes", name: "Notes bot", channel: "none", owner: "human", capabilities: ["call-mcp-tool"], autonomy: "rules", ceiling: "L2" };

function home(change: Partial<BotProfile> | undefined, rules: AutonomyRule[] = allowAll): string {
  const dir = mkdtempSync(path.join(tmpdir(), "zen-bot-limits-"));
  if (change !== undefined) addBot(dir, human, { ...profile, ...change }, at);
  if (rules.length > 0) saveAutonomy(dir, human, rules, at);
  return dir;
}
const create = (dir: string, source: unknown = bot) => requestAction({ kind: "task.create", params: { title: "From a bot" }, source }, { home: dir, now: at });
const lastAction = (dir: string) =>
  readdirSync(path.join(dir, "audit")).flatMap((f) => readFileSync(path.join(dir, "audit", f), "utf8").split("\n").filter(Boolean))
    .map((l) => JSON.parse(l) as { action: string; actor: string; detail: Record<string, unknown> }).filter((l) => l.action.startsWith("action.")).at(-1);

/** Refused with this rule, nothing written but one audit line that says who and why. */
async function refused(dir: string, rule: string, source: unknown = bot): Promise<void> {
  const out = await create(dir, source);
  assert.deepEqual([out.outcome, out.rule], ["refused", rule]);
  assert.equal(readTasks(dir).tasks.length, 0);
  const line = lastAction(dir);
  assert.deepEqual([line?.action, line?.detail["rule"]], ["action.deny", rule]);
  assert.match(String(line?.detail["why"]), /^Refused: /);
  assert.match(line?.actor ?? "", /bot:/i);
}

describe("the limits of a bot (P6-089)", () => {
  it("inside its limits, the autonomy rules decide as for any agent", async () => {
    assert.equal((await create(home({}))).outcome, "done");
    assert.equal((await create(home({}, []))).outcome, "asks", "no rule: the engine asks, the limits allow nothing");
  });

  it("a capability that is not in the list is refused, whatever the rules say", async () => {
    await refused(home({ capabilities: ["read", "send-message"] }), "bot:capability");
    await refused(home({ capabilities: [] }), "bot:capability");
  });

  it("an action above the ceiling is refused, not asked", async () => {
    await refused(home({ ceiling: "L1" }), "bot:ceiling");
    await refused(home({ ceiling: "L0" }, []), "bot:ceiling");
  });

  it("an unknown or removed bot is refused", async () => {
    await refused(home(undefined), "bot:unknown");
    const dir = home({});
    assert.equal((await create(dir)).outcome, "done");
    removeBot(dir, human, "notes", at);
    const out = await create(dir);
    assert.deepEqual([out.outcome, out.rule], ["refused", "bot:unknown"]);
  });

  it("another spelling of the id is not the bot, and no bot acts as the human", async () => {
    for (const id of ["BOT:notes", "bot:Notes", " bot:notes", "bot:", "bot:notes "]) await refused(home({}), "bot:unknown", { kind: "agent", id });
    await refused(home({}), "bot:human", { kind: "human", id: "bot:notes" });
    await refused(home({ ceiling: "L1" }), "bot:ceiling", { kind: "automation", id: "bot:notes" });
  });

  it("a list of bots that cannot be read refuses", async () => {
    const dir = home(undefined);
    mkdirSync(path.join(dir, "control"), { recursive: true });
    writeFileSync(path.join(dir, "control", "bots.json"), JSON.stringify({ v: 1, bots: [{ id: "notes" }] }));
    await refused(dir, "bot:damaged");
  });

  it("a bot set to ask asks, also where a rule allows; a deny stays a deny", async () => {
    const out = await create(home({ autonomy: "ask" }));
    assert.deepEqual([out.outcome, out.rule], ["asks", "bot:ask"]);
    const denied = await create(home({ autonomy: "ask" }, [{ agent: "bot:notes", kind: "call-mcp-tool", decision: "deny" }]));
    assert.deepEqual([denied.outcome, denied.rule], ["refused", "autonomy:0"]);
  });

  it("the engine is not asked after a refusal, and nobody else is touched", () => {
    const dir = home({ ceiling: "L1" });
    const action: Classified = { level: "L2", kind: "call-mcp-tool", why: "calls an MCP tool" };
    let asked = 0;
    const engine = () => { asked += 1; return { decision: "allow", level: "L2", kind: "call-mcp-tool", rule: "x", why: "x" } as const; };
    assert.equal(withBotLimits(dir, bot, action, engine).decision, "deny");
    assert.equal(asked, 0);
    for (const source of [human, { kind: "agent", id: "session:abc" }, { kind: "agent" }, { kind: "human", id: "chat:1" }] as const) assert.equal(withBotLimits(dir, source, action, engine).rule, "x");
    assert.equal(asked, 4);
  });
});
