// P6-155: the numbers card reads the object of the server and says each number in plain words; both languages have every word.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMetrics } from "../src/core/metrics.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import { metricsAr, metricsEn } from "../ui/src/lib/i18n-metrics.ts";
import { casesWords, readMetrics, toMetrics, valueWords } from "../ui/src/lib/metrics.ts";

const view = buildMetrics({ connects: [], replies: [], tasks: Array.from({ length: 5 }, () => ({ done: true, noEvidence: false, proof: true })), decisions: 5, sendBacks: 0, incidents: [], guard: { tried: 8, refused: 8 }, sessions: [] });
const en = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate("en", k, v);
const ar = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate("ar", k, v);

test("the server's object is the one the page reads, and a wrong shape is refused", () => {
  assert.deepEqual(toMetrics(JSON.parse(JSON.stringify(view)))?.metrics.map((m) => m.id), view.metrics.map((m) => m.id));
  assert.equal(toMetrics({ v: 2 }), undefined);
  assert.equal(toMetrics(null), undefined);
});

test("a number with enough cases shows its value and its count; the others say why not", () => {
  const by = (id: string) => view.metrics.find((m) => m.id === id)!;
  assert.equal(valueWords(by("verified-success") as never, en), "100 %");
  assert.equal(casesWords(by("verified-success") as never, en), "5 of 5 · 5 cases");
  assert.equal(valueWords(by("human-help") as never, en), "1 per task");
  assert.equal(valueWords(by("repair-success") as never, en), "Not enough yet");
  assert.equal(casesWords(by("repair-success") as never, en), "0 tried");
  assert.equal(valueWords(by("unknown-time") as never, en), "Not enough yet");
  assert.equal(casesWords(by("unknown-time") as never, en), "over 0 sessions");
  assert.equal(valueWords(by("guard-tests") as never, en), "100 %");
});

test("every word exists in Arabic and keeps its {values}", () => {
  for (const k of Object.keys(metricsEn) as (keyof typeof metricsEn)[]) {
    assert.ok(metricsAr[k].length > 0, k);
    assert.deepEqual(metricsAr[k].match(/\{\w+\}/g)?.sort(), metricsEn[k].match(/\{\w+\}/g)?.sort(), k);
  }
  assert.equal(ar("metrics.title"), "أرقام ZenArch");
});

test("a read that fails or is refused gives undefined", async () => {
  assert.equal(await readMetrics((async () => { throw new Error("down"); }) as unknown as typeof fetch), undefined);
  assert.equal(await readMetrics((async () => new Response("no", { status: 401 })) as unknown as typeof fetch), undefined);
  assert.equal((await readMetrics((async () => Response.json(view)) as unknown as typeof fetch))?.min, 5);
});

test("unknown time is a share of time over sessions, never \"0 of N cases\"", () => {
  const m = { id: "unknown-time", state: "ok", cases: 142, value: 0.98, unit: "share" } as const;
  assert.equal(valueWords(m, en), "98 %");
  assert.equal(casesWords(m, en), "over 142 sessions");
  assert.ok(!casesWords(m, en).includes(" of "));
});

test("repair success: of the repairs tried, with the tell-only incidents apart (audit 18/12/2026)", () => {
  const m = { id: "repair-success", state: "ok", cases: 7, value: 1 / 7, unit: "share", counted: 1, told: 6 } as const;
  assert.equal(valueWords(m, en), "14 %");
  assert.equal(casesWords(m, en), "1 of 7 tried · 6 only told");
  assert.equal(casesWords({ ...m, state: "not-enough", cases: 0, value: null, counted: 0 }, en), "0 tried · 6 only told");
});
