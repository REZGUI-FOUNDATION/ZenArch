# P6-061: universal capture

Task [P6-061](../../tasks/phase-6.md), milestone M6-D. Status: design, written 15/12/2026 by the phase 6 cloud run. Board question Q6 (who sorts a capture) answered A by the board's standing answer of 15/12/2026.

## Problem
On the move the human sees something worth keeping: a photo, a link, a voice note, a screenshot. It should land in ZenArch in one tap and end up in the right project, with no model and nothing sent anywhere.

## Options for sorting (Q6)
| Option | Verdict |
|---|---|
| A. The human picks the project; ZenArch suggests one by plain rules | **Recommended (Q6, A)** |
| B. The lead session sorts it as a task | Later, as a task the human starts |
| C. The local model gateway suggests | Later, opt-in, community plugin |

## What a capture is
| Kind | Accepted | Checked by | Limit |
|---|---|---|---|
| `photo`, `screenshot` | PNG, JPEG, WebP | first bytes, as chat uploads (`src/core/uploads.ts`) | 10 MiB |
| `voice` | Ogg, MP4 audio (`.m4a`), WAV, MP3; first bytes checked 15/12/2026 on files written by ffmpeg and named by `file` (P6-070) | first bytes | 20 MiB |
| `link` | one `http://` or `https://` URL, at most 2000 characters, and an optional note | URL parse | 4 KiB |

ZenArch never fetches the link, never transcribes the voice note, never reads text in the image. It keeps what it was given.

## Where it is stored
`<home>/captures/<id>/` (folder 0o700, files 0o600): the file as `<id>-<safe name>` and a sidecar `<id>.json` `{ id, kind, name, size, mime, at, label, project?, from }`. `from` is `pc` or `phone:<id>`. The label is S2; a link or note with a secret-scanner hit is S3 and the note is redacted. Captures are in the backup (P4-046) like the rest of the home.

## Sorting
1. A new capture has no project and shows in the inbox (P6-041) as `capture:<id>`.
2. The human picks a project; the sidecar gets `project` and the audit log `capture.sort`. Moving it again is allowed, audited the same way.
3. **Suggestions**, in this order, first match wins, shown as one pre-selected choice the human can change:
   - a rule in control document `capture-rules.json` `{ v: 1, rules: [{ domain, project }] }` for a link's host name;
   - the project of the newest session the human opened in the cockpit;
   - none.
4. Rules are added and removed by the human only, audited.

## Server
`POST /api/captures` (one file as the raw body with `kind` and `name` in the query, as chat uploads do, or one link as JSON; P6-064 chose this over multipart), on the `127.0.0.1` listener and on the phone listener's allow-list (P6-001). `GET /api/captures/<id>` serves the file to the cockpit only (same checks as uploads). `POST /api/captures/sort` (also from a paired phone), and the rules at `GET` and `POST /api/captures/rules` and `POST /api/captures/rules/remove` (PC only, P6-071). All writes pass the shared write checks.

## Security under the policy engine and rule 14
- A capture is data, never an order. A link in it is not opened, and an agent gets a capture only when the human hands it on, through the send gate (S2 to an agent session).
- No model, no upload, no fetch.

## Tests
- A PNG photo and a link are kept with S2; a file whose bytes do not match its type is refused (415); over the limit gets 413.
- A link to a host with a rule suggests that project; without a rule, the last opened project.
- Sorting writes the project and one audit line; an agent source is refused.

## Split
| Row | Part | Lines (estimate) |
|---|---|---|
| P6-070 | Core: the capture store and its type checks | 190 |
| P6-064 | Server: the capture routes | 180 |
| P6-065 | Core: sort, the suggestion rules, `capture-rules.json` | 170 |
| P6-071 | Server: the sort route and the capture rules routes | 120 |
| P6-066 | UI: the capture button on the phone layout | 200 |
