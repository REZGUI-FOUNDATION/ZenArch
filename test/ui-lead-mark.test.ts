// The "may lead" mark on screen (P6-124): the id the page sends is the id of the register, the server's answer decides
// what the page says, and the link on the Health page finds Sessions also when its tab is turned off.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { mayLead } from "../src/core/leads.ts";
import { agentsRoute } from "../src/server/agents-route.ts";
import { PHONE_WRITE_PATHS } from "../src/server/phone-listener.ts";
import { startServer } from "../src/server/http.ts";
import { LEAD, markLead, sessionId, takeLeadWanted, wantLead } from "../ui/src/lib/lead-mark.ts";
import { screenOf, withOpen } from "../ui/src/lib/places.ts";
import { visibleTabs } from "../ui/src/lib/prefs.ts";

test("a mark is set and taken back on the real route, and a wrong id gives the server's reason", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-lead-mark-"));
  const s = await startServer({ home, port: 0, token: "t", routes: [agentsRoute(home)] });
  const base = `http://127.0.0.1:${s.port}`;
  const here = ((url: string, init: RequestInit) => fetch(`${base}${url}`, { ...init, headers: { ...(init.headers as object), origin: base, "x-zenarch-token": "t" } })) as typeof fetch;
  try {
    const id = sessionId("0a1b2c3d-0000-4000-8000-000000000001");
    assert.deepEqual(await markLead(id, true, here), { ok: true });
    assert.equal(mayLead(home, id), true);
    assert.deepEqual(await markLead(id, false, here), { ok: true });
    assert.equal(mayLead(home, id), false);
    const bad = await markLead("no id", true, here);
    assert.ok(!bad.ok && bad.why.length > 0);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
  assert.deepEqual(await markLead("session:x", true, (async () => { throw new Error("off"); }) as unknown as typeof fetch), { ok: false, why: "" });
  assert.ok(!PHONE_WRITE_PATHS.includes(LEAD), "never from a phone");
});

test("Sessions opens from a link also when its tab is turned off, and only its first opening shows where the button is", () => {
  const off = visibleTabs("seat", ["sessions"]);
  assert.ok(!off.includes("sessions"));
  assert.equal(screenOf("sessions", withOpen(off, "sessions"), false), "sessions");
  assert.equal(takeLeadWanted(), false);
  wantLead();
  assert.deepEqual([takeLeadWanted(), takeLeadWanted()], [true, false]);
});
