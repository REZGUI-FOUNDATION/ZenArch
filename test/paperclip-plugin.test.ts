import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import { DONE_ISSUES_QUERY, DONE_REFRESH_MS, OPEN_ISSUES_QUERY, PaperclipClient } from "../src/adapters/paperclip/client.ts";
import { createPaperclipPlugin } from "../src/adapters/paperclip/plugin.ts";
import { foldAgents } from "../src/core/agents.ts";
import { EventBus } from "../src/core/events.ts";
import { Journal } from "../src/core/journal.ts";
import { Registry } from "../src/core/registry.ts";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/paperclip/zen-2026-12-13.json", import.meta.url), "utf8"));
const methods: string[] = [];
const issueQueries: string[] = [];
const state = { agents: structuredClone(fixture.agents), fail: false, oldPaperclip: false };
const server = createServer((req, res) => {
  methods.push(req.method ?? "");
  const full = new URL(req.url ?? "", "http://x");
  const url = full.pathname;
  if (url.endsWith("/issues")) issueQueries.push(full.search);
  if (state.oldPaperclip && full.search !== "") return void res.writeHead(400, { "content-type": "application/json" }).end("{}");
  const body = state.fail ? undefined
    : url === "/api/companies" ? [{ id: "company-1", name: "ZenarCh", status: "active", budgetMonthlyCents: 0 }, { id: "old", name: "Old", status: "archived" }]
    : url === "/api/companies/company-1/agents" ? state.agents
    : url === "/api/companies/company-1/issues" ? fixture.issues
    : url.startsWith("/api/companies/company-1/") ? []
    : undefined;
  res.writeHead(body === undefined ? 500 : 200, { "content-type": "application/json" });
  res.end(JSON.stringify(body ?? { error: "x" }));
});
let base = "";
before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(check: () => boolean, ms = 4_000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end && !check()) await sleep(25);
  return check();
}

test("issues: only the open ones, lean, one page; the plain list when Paperclip refuses the query", async () => {
  const client = new PaperclipClient(base);
  issueQueries.length = 0;
  assert.deepEqual(await client.openIssues("/companies/company-1"), fixture.issues);
  assert.deepEqual(issueQueries, [OPEN_ISSUES_QUERY]);
  state.oldPaperclip = true;
  try {
    assert.deepEqual(await client.openIssues("/companies/company-1"), fixture.issues);
    assert.deepEqual(issueQueries, [OPEN_ISSUES_QUERY, OPEN_ISSUES_QUERY, ""]);
  } finally {
    state.oldPaperclip = false;
  }
  await assert.rejects(client.openIssues("/companies/none"), /HTTP 500/, "another error is not hidden");
});

test("done issues: read at most once in ten minutes, GET only; a failure keeps the last list", async () => {
  const client = new PaperclipClient(base);
  issueQueries.length = 0;
  const t0 = 1_000_000;
  assert.deepEqual(await client.doneIssues("/companies/company-1", t0), fixture.issues);
  assert.deepEqual(await client.doneIssues("/companies/company-1", t0 + DONE_REFRESH_MS - 1), fixture.issues);
  assert.deepEqual(issueQueries, [DONE_ISSUES_QUERY], "the second read came from the last list");
  state.fail = true;
  try {
    assert.deepEqual(await client.doneIssues("/companies/company-1", t0 + DONE_REFRESH_MS), fixture.issues, "kept after a failure");
    assert.equal(await client.doneIssues("/companies/none", t0), undefined, "none read yet: no list, no throw");
  } finally {
    state.fail = false;
  }
  assert.ok(methods.every((m) => m === "GET"));
});

test("the client refuses any address that is not loopback http", () => {
  assert.throws(() => new PaperclipClient("http://192.168.1.5:3100"), /loopback/);
  assert.throws(() => new PaperclipClient("https://127.0.0.1:3100"), /loopback/);
  assert.doesNotThrow(() => new PaperclipClient("http://localhost:3100"));
});

test("journals a snapshot only on change, one outage record while down, recovery, and stops when disabled", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-paperclip-"));
  const registry = new Registry(new EventBus());
  registry.register(createPaperclipPlugin({ home, baseUrl: base }));
  await registry.enable("paperclip", { pollMs: 1000 });
  const records = () => new Journal(home).readAll().records;
  const snaps = () => records().filter((r) => r.type === "orchestrator.agents");
  assert.ok(await until(() => snaps().length === 1));
  const first = snaps()[0]!;
  assert.equal(first.source, "paperclip");
  assert.equal((first.data as { agents: unknown[] }).agents.length, 9);
  await sleep(1200);
  assert.equal(snaps().length, 1, "an unchanged company writes nothing");
  state.agents[0].status = "running";
  assert.ok(await until(() => snaps().length === 2));
  assert.equal((snaps()[1]!.data as { agents: { state: string }[] }).agents[0]!.state, "working");
  state.fail = true;
  assert.ok(await until(() => records().some((r) => r.type === "orchestrator.unreachable")));
  await sleep(1200);
  assert.equal(records().filter((r) => r.type === "orchestrator.unreachable").length, 1, "the same error is written once");
  // Chaos test P4-054: the cut shows as unreachable with its time, then recovers with the same snapshot.
  const cut = foldAgents(records())[0]!;
  assert.equal(cut.unreachableSince, records().find((r) => r.type === "orchestrator.unreachable")!.ts);
  assert.equal(cut.agents.length, 9, "the last known agents stay on screen");
  state.fail = false;
  assert.ok(await until(() => records().some((r) => r.type === "orchestrator.reachable")));
  assert.equal(foldAgents(records())[0]!.unreachableSince, undefined);
  assert.equal(snaps().length, 2, "an unchanged company after the outage writes no new snapshot");
  state.fail = true;
  assert.ok(await until(() => records().filter((r) => r.type === "orchestrator.unreachable").length === 2), "a second outage is written again");
  await registry.disable("paperclip");
  state.fail = false;
  state.agents[0].status = "idle";
  const count = records().length;
  await sleep(1300);
  assert.equal(records().length, count, "nothing after disable");
  assert.ok(methods.every((m) => m === "GET"));
  assert.ok(!readFileSync(path.join(home, "events", new Journal(home).days()[0] + ".jsonl"), "utf8").includes("budgetMonthlyCents"));
});
