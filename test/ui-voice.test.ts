import assert from "node:assert/strict";
import { test } from "node:test";
import { canSend } from "../ui/src/lib/composer.ts";
import { DEFAULT_PREFS, parsePrefs } from "../ui/src/lib/prefs.ts";
import { errorKey, joinText, mergeTranscript, readResults, speechSupported, voiceLang } from "../ui/src/lib/voice.ts";
import type { RecognitionEvent } from "../ui/src/lib/voice.ts";

test("speech support is found by either name", () => {
  class R {}
  assert.equal(speechSupported({}), false);
  assert.equal(speechSupported({ SpeechRecognition: R as never }), true);
  assert.equal(speechSupported({ webkitSpeechRecognition: R as never }), true);
});

test("the dictation language follows the screen", () => {
  assert.equal(voiceLang("ar"), "ar-DZ");
  assert.equal(voiceLang("en"), "en-US");
});

test("final text is joined to the draft, interim text is kept apart", () => {
  assert.equal(joinText("", " hello "), "hello");
  assert.equal(joinText("a", "b"), "a b");
  assert.equal(joinText("a\n", "b"), "a\nb");
  assert.equal(joinText("a", "  "), "a");
  assert.deepEqual(mergeTranscript("hi", " wor ", "there"), { draft: "hi there", interim: "wor" });
});

test("results are split into final and interim", () => {
  const e: RecognitionEvent = { resultIndex: 1, results: { length: 3, 0: { isFinal: true, 0: { transcript: "old" } }, 1: { isFinal: true, 0: { transcript: "new " } }, 2: { isFinal: false, 0: { transcript: "maybe" } } } };
  assert.deepEqual(readResults(e), { final: "new", interim: "maybe" });
});

test("errors map to short messages", () => {
  assert.equal(errorKey("not-allowed"), "voice.denied");
  assert.equal(errorKey("network"), "voice.network");
  assert.equal(errorKey("no-speech"), "voice.noSpeech");
  assert.equal(errorKey("weird"), "voice.failed");
});

test("the voice preference is off unless saved as true", () => {
  assert.equal(DEFAULT_PREFS.voice, false);
  assert.equal(parsePrefs(null).voice, false);
  assert.equal(parsePrefs('{"voice":"yes"}').voice, false);
  assert.equal(parsePrefs('{"voice":true}').voice, true);
});

test("send needs text or files, and nothing holding it back", () => {
  const base = { text: "", busy: false, capable: true };
  assert.equal(canSend(base), false);
  assert.equal(canSend({ ...base, files: 1 }), true);
  assert.equal(canSend({ ...base, files: 1, blocked: true }), false);
  assert.equal(canSend({ ...base, text: "x", busy: true }), false);
});
