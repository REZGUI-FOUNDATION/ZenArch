# P7-061: context bridge

Task [P7-061](../../tasks/phase-7.md), milestone M7-D. Status: design, written 15/12/2026 by the phase 7 cloud run.

## Problem
Work moves between sessions and models: a task goes to a new lead, a lead hands over to a fresh session at 60 % of its context (P2-064), a child reports to its parent (P7-001), a lead asks a gateway (P7-040). Each needs the context the next one lacks, and none may carry data past its sensitivity ceiling.

## Options
| Option | Verdict |
|---|---|
| A. One pure "pack" built from ZenArch's own records (brief, hand-over brief, receipts, report), labelled and passed through the send gate | **Recommended** |
| B. Copy a session's transcript to the next one | Refused: it reads a tool's private files and moves everything, secrets included. |
| C. A model summarises the context | Refused: no model inside ZenArch. |

## Recommendation
1. **What moves**, in this order, each as its own section of one Markdown text:
   - the brief of the task (P3-030, P7-011);
   - the hand-over brief, when there is one (P2-064);
   - the receipts of the task and of its children: the claim, the proof, the effect and the undo line (P3-057), newest first;
   - the last report of each level, when the target is the parent lead.
   Nothing else: no journal lines, no transcript, no file contents, no data of another project.
2. **Labels.** Each section is labelled by the sensitivity rules (`labelText`, P4-028); the pack's level is the highest.
3. **Send gate on the way.** The pack names its destination: `agent-session` (a hand-off or a channel message) or `local-model` (a routed request). A section the gate holds is replaced by the placeholder, and the hold is audited (`send.held`) with the level and the reason, never the content. S3 never goes to a model.
4. **Size.** At most 64 KiB. Past it, the oldest receipts go first, and a line says how many were left out.
5. **Direction.** ZenArch builds the pack and sends it as text; it never reads a model's memory or a tool's session files.

## Entity changes
None: the pack is built on demand and not stored. Its sending is an action of the caller (hand-off, report, routed request).

## Files and contracts
| File | Change |
|---|---|
| `src/core/context-pack.ts` (new) | pure `buildPack(parts, destination) -> { text, held: HeldPart[], left: number }` |
| callers | the hand-off (P3-032), the hand-over (P2-064), the child report (P7-006) and `zenarch_route` (P7-049) use it |

## Limits
- 64 KiB per pack; at most 50 receipts.

## Tests
- Same parts, same text.
- An S3 section is held for a model and for a session above its ceiling; the placeholder never repeats the data.
- A pack over the limit drops the oldest receipts and says how many.

## Board questions
None.

## Split
P7-064 (the pack and the gate), P7-069 (the pack in the hand-off and the hand-over), P7-066 (docs).
