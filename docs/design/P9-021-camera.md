# P9-021: camera on explicit request only

Task [P9-021](../../tasks/phase-9.md), milestone M9-B. Status: design, written 15/12/2026 by the cloud run `phase-9-10`.

## Problem
A photo of a receipt, a whiteboard or a broken part is a quick way to hand work to ZenArch. A camera is also the most private sensor in the room. It must open only when the human asks, show that it is open, and keep what it took on the PC.

## Options
| Option | Verdict |
|---|---|
| A. The browser's camera, one photo or a clip of at most 10 seconds, on a click of the human, saved through the capture route | **Recommended** |
| B. A camera an agent may open through a tool | Refused: an agent never opens the human's camera |
| C. Camera devices of the home (phase 9 devices) | Not here: they are device plugins (P9-061), read like any other device |

## Recommendation
1. **Only a click opens it.** The capture button calls `getUserMedia` in the page. No server route, MCP tool, plugin or schedule can open the camera; there is no code path for it outside the click.
2. **One photo or one short clip.** A photo is one frame; a clip stops at 10 seconds. The tracks are stopped as soon as the capture ends or the dialog closes, so the browser's own indicator goes off.
3. **A visible sign.** While the camera is open the dialog shows the live preview and a red sign. Nothing is taken until the human presses the shutter.
4. **Where it goes.** The file is posted to the capture route of phase 6 (P6-064), which keeps it in the data home with label S2 and its own size limits. The human sees the photo before saving and can discard it.
5. **Address.** `http://127.0.0.1` counts as a secure context in browsers, so the camera works on the PC. On a phone, the private-network listener of phase 6 decides it (P6-002).
6. **Off by default.** The button appears only when the capture route exists and the human turned the camera on in Settings.

## Files and contracts
| File | Change |
|---|---|
| `ui/` capture dialog | camera preview, shutter, 10-second clip, stop of every track on close |
| `src/server/` | none new: the capture route of P6-064 |

## Limits
- One capture per click; a clip is at most 10 seconds; image and video types as P6-064 allows.
- No face or object detection: ZenArch ships no model.

## Tests
- Headless browser with a fake camera (the browser's fake media flag): the dialog shows the sign, a photo is saved through the capture route, and every track is stopped after close.
- No route of the server opens or asks for the camera (a code search test for `getUserMedia` outside the dialog).
- A clip longer than 10 seconds is cut at 10.

## Split
P9-025 (UI, waits for P6-064 of the run `phase-6`). No new row.
