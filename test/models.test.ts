import assert from "node:assert/strict";
import { test } from "node:test";
import type { PublicAssistantSettings } from "../src/core/local-model.ts";
import { modelList } from "../src/core/models.ts";
import type { SessionRow } from "../src/core/status.ts";

const session = (id: string, extra: Partial<SessionRow> = {}): SessionRow => ({ session: id, state: "working", ended: false, firstTs: "t", lastTs: "t", lastEvent: "e", prompts: 0, toolCalls: 0, toolFailures: 0, ...extra });
const settings: PublicAssistantSettings = {
  local: { enabled: true, endpoint: "http://127.0.0.1:4000/v1", model: "llama-3", images: false, keySet: true },
  gateways: [
    { id: "default", name: "Home box", endpoint: "http://127.0.0.1:4000/v1", images: false, keySet: true },
    { id: "g-2", name: "Spare", endpoint: "http://localhost:11434/v1", images: false, keySet: false },
  ],
  active: "default",
};

test("sessions with and without a model, gateways picked, refreshed or silent", () => {
  const rows = modelList([session("abc12345-1", { project: "blog", model: "Opus", cwd: "/home/me/blog" }), session("def67890-2", { ended: true })], settings, { "g-2": { error: "connect ECONNREFUSED" } });
  assert.deepEqual(rows, [
    { id: "session:abc12345-1", kind: "session", name: "blog", ended: false, model: "Opus" },
    { id: "session:def67890-2", kind: "session", name: "def67890", ended: true, reason: "its tool has not reported a model yet" },
    { id: "gateway:default", kind: "gateway", name: "Home box", address: "http://127.0.0.1:4000/v1", model: "llama-3" },
    { id: "gateway:g-2", kind: "gateway", name: "Spare", address: "http://localhost:11434/v1", reason: "the gateway did not answer: connect ECONNREFUSED" },
  ]);
  assert.doesNotMatch(JSON.stringify(rows), /\/home\/me|keySet/, "no full path, nothing about keys");
});

test("a refresh lists the gateway's models; no refresh says how to get them", () => {
  const rows = modelList([], { ...settings, active: "g-2" }, { default: { models: ["a", "b"] } });
  assert.deepEqual(rows[0]!.models, ["a", "b"]);
  assert.equal(rows[0]!.model, undefined);
  assert.equal(rows[1]!.model, "llama-3", "the picked model belongs to the active gateway");
  const { active: _, ...none } = settings;
  assert.deepEqual(modelList([], none)[1]!.reason, "no model picked; press Refresh to list its models");
});
