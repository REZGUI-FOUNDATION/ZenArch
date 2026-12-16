// "Help develop ZenArch" on screen (P6-103): what the card shows is what goes out, one card at most, and only the
// project's own form is opened. Pure, but for a pretend answer of the server.
import assert from "node:assert/strict";
import { test } from "node:test";
import { REMEDIES } from "../src/core/repair/remedies.ts";
import { shareUrl } from "../src/core/repair/share.ts";
import { makeShared, platform } from "../src/core/repair/shared.ts";
import type { ShareView as Server } from "../src/server/share-route.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import type { T } from "../ui/src/lib/i18n.ts";
import { faultText, willSteps } from "../ui/src/lib/health-words.ts";
import type { Health } from "../ui/src/lib/health.ts";
import { INITIAL, reduce } from "../ui/src/lib/stream.ts";
import { editedText, hasNews, isForm, offerOf, postShare, symptomOf, takeWanted, wantShare } from "../ui/src/lib/share.ts";
import type { Offer, Sent, ShareView } from "../ui/src/lib/share.ts";

const en: T = (key, vars) => translate("en", key, vars);
const ar: T = (key, vars) => translate("ar", key, vars);
const server: Server = { mode: "ask", damaged: false, asking: true, waits: null, maxAWeek: 3, ready: [], never: [], sent: [] };
/** The page's type is the server's type: a changed shape stops the type check here. */
const view: ShareView = server;

const at = new Date("2026-12-16T10:00:00.000Z");
const remedy = { ...REMEDIES.find((r) => r.id === "index-remove")!, id: "learned-index", origin: "local" as const };
function file(edit: { title?: string; reason?: string } = {}): Offer {
  const outcomes = [1, 2, 3, 4, 5].map((h) => ({ at: new Date(at.getTime() - h * 3_600_000).toISOString(), ok: true, version: "0.1" })).reverse();
  const made = makeShared(remedy, { steps: [...remedy.steps], state: "none", outcomes }, { at, version: "0.1" }, platform(), edit);
  if ("problems" in made) throw new Error(made.problems.join("; "));
  return { id: made.id, path: made.path, title: made.repair.title, reason: made.repair.reason, text: made.text };
}

test("the file on the card is the file of the server, also with other words in it", () => {
  const offer = file();
  assert.equal(editedText(offer, offer.title, offer.reason), offer.text);
  const words = { title: "The index comes back", reason: "It is built again from the journal." };
  assert.equal(editedText(offer, words.title, words.reason), file(words).text);
});

test("one card at most, none when it must not ask, and news only when there is something to look at", () => {
  const offer = file();
  const sent: Sent = { id: offer.id, at: at.toISOString(), how: "gh", state: "sent", link: null, text: offer.text, seen: true };
  assert.equal(offerOf({ ...view, ready: [offer, { ...offer, id: "other" }] })?.id, offer.id);
  assert.equal(offerOf({ ...view, ready: [offer], asking: false }), undefined);
  assert.equal(offerOf({ ...view, ready: [offer], damaged: true }), undefined);
  assert.deepEqual([hasNews(undefined), hasNews(view), hasNews({ ...view, ready: [offer] }), hasNews({ ...view, sent: [sent] }), hasNews({ ...view, sent: [{ ...sent, seen: false }] })], [false, false, true, false, true]);
});

test("the fault and the steps of a repair have plain words in both languages", () => {
  const { id } = file();
  for (const t of [en, ar]) {
    assert.notEqual(faultText(symptomOf(id), t), symptomOf(id));
    assert.ok(!willSteps(remedy.steps, t).includes(remedy.steps[0]!));
  }
});

test("an answer brings only its own part: what the stream sent meanwhile stays", () => {
  const whole = { state: "ok", parts: [{ part: "disk" }], share: { mode: "ask" } } as unknown as Health;
  const state = reduce(INITIAL, { type: "health", health: whole });
  const newer = reduce(state, { type: "health", health: { ...whole, state: "broken" } as Health });
  const after = reduce(newer, { type: "health", health: { share: { mode: "never" } } as Partial<Health> });
  assert.deepEqual([after.health?.state, after.health?.share?.mode], ["broken", "never"]);
  assert.equal(reduce(INITIAL, { type: "health", health: { share: { mode: "never" } } as Partial<Health> }).health, undefined);
});

test("only the project's form on GitHub is opened", async () => {
  const offer = file();
  const form = shareUrl(offer.id, offer.text);
  assert.ok(isForm(form.url));
  for (const bad of ["javascript:alert(1)", "http://github.com/x", "https://github.com.example.org/", "https://github.com/someone/else/issues/new?x=1", 7, undefined]) assert.equal(isForm(bad), false);
  const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  const good = await postShare({ op: "open", id: offer.id }, reply(200, { ok: true, ...form, text: offer.text, share: view }));
  assert.deepEqual(good.ok && good.opened, { ...form, text: offer.text });
  const other = await postShare({}, reply(200, { ok: true, url: "https://example.org/", text: "x", share: view }));
  assert.equal(other.ok && other.opened, undefined);
  assert.deepEqual(await postShare({}, reply(409, { error: "Nothing was sent." })), { ok: false, why: "Nothing was sent." });
  assert.deepEqual(await postShare({}, (async () => { throw new Error("off"); }) as unknown as typeof fetch), { ok: false, why: "" });
});

test("the link on the Health page brings the place into view once", () => {
  assert.equal(takeWanted(), false);
  wantShare();
  assert.deepEqual([takeWanted(), takeWanted()], [true, false]);
});
