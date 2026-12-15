# P9-020: voice, local first

Task [P9-020](../../tasks/phase-9.md), milestone M9-B. Status: design, written 15/12/2026 by the cloud run `phase-9-10`. Board question Q17 is answered A by the board's standing answer of 15/12/2026.

## Problem
"A spoken order reaches a card." ZenArch ships no model (intent list), so it cannot turn speech into text itself. Some browser speech services send the audio to a server [TO VERIFY per browser], which rule 5 forbids as a silent path. And a spoken order must never act by itself: speech is easy to mishear, and anyone in the room can speak.

## Options (Q17)
| Option | Verdict |
|---|---|
| A. A local speech plugin the user installs, isolated, off by default; the browser's own service only where it is shown to stay on the device | **Recommended, taken** |
| B. The browser's speech service with a notice | Refused as a default: the audio may leave the PC |
| C. No voice in phase 9 | Kept if no local engine is installed: the button is simply absent |

## Recommendation
1. **Voice is an input method, not a new path.** The transcript lands in the same text box the human types in (a new task or a chat message). Nothing is created or sent until the human presses the usual button. So a spoken order passes every check a typed one passes, and no more.
2. **Push to talk only.** The human holds the button (or presses it once to start and once to stop). Recording stops at 60 seconds. There is no wake word and no listening in the background. While the microphone is open the page shows a red sign with a timer, next to the browser's own indicator.
3. **Audio path.** The browser records with `MediaRecorder` and posts the clip to `POST /api/voice/transcribe` on loopback (token and Origin checks of `write.ts`). The server passes it, in memory, to the plugin that provides the service `speech-to-text`, through the plugin host. The clip is never written to the journal, the index or the control state, and is dropped once the text returns.
4. **The plugin.** A plugin provides the service `speech-to-text`: audio in (WebM or WAV, at most 2 MiB), text out (at most 4 KiB). It runs isolated (P4-015). The core refuses to use a speech plugin whose manifest declares any `net` permission: the audio cannot leave the PC through it. This repository ships the contract and a fake plugin for tests only. An engine adapter (for example one that calls a speech engine the user installed) is a community plugin [TO VERIFY which local engines run on a dual-core laptop].
5. **The browser's own service** may be offered later only when the browser states that recognition runs on the device [TO VERIFY the browser API that states it]; otherwise it is never used.
6. **Labels.** The audio and the transcript are S2. The transcript is shown before anything else happens, so the human sees what was heard.
7. **Off by default.** No speech plugin is installed, so the button is not shown. Installing one goes through the plugin check (P4-020).

## Files and contracts
| File | Change |
|---|---|
| `src/core/speech.ts` (new) | pure `checkSpeechPlugin(manifest)` (service present, no `net`); `transcribe(host, clip)` with size and time limits |
| `src/server/voice-route.ts` (new) | `POST /api/voice/transcribe`, 404 when no speech plugin |
| `test/fixtures/plugins/fake-speech/` (new) | returns a fixed transcript for a fixed clip |
| `ui/` | push-to-talk button next to the task and chat boxes |

## Limits
- 60 seconds, 2 MiB of audio, 4 KiB of text, 30 seconds for the plugin to answer; past each, the clip is refused with a plain sentence.
- One transcription at a time; a second press waits.
- A plugin crash returns "voice not available" and leaves the typed path untouched.

## Tests
- A speech plugin that declares `net` is refused and never receives audio.
- The fake plugin's transcript fills the box and creates no task and no action (milestone M9-B).
- A clip over the size or time limit is refused; the plugin is never called.
- The audio never appears in the journal, the audit log or the data home.

## Split
P9-022 (the contract and the fake plugin), P9-028 (server route), P9-023 (transcript into the draft card), P9-024 (UI), then P9-026 (test) and P9-027 (docs).
