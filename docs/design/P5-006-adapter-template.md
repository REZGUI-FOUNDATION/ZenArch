# P5-006: adapter template

Task [P5-006](../../tasks/phase-5.md), milestone M5-F. Status: design, written 15/12/2026 by the phase 5 cloud run.

## Problem
Exit condition of phase 5: a developer adds a tool in under an hour from a template [TO VERIFY by a volunteer trial]. Two real adapters exist (`src/adapters/claude-code/`, `src/adapters/paperclip/`), but nothing says which parts are the pattern and which are tool details.

## Options
1. **A copyable folder** `templates/adapter/` with a working fake adapter, sample events and tests, plus a short guide.
2. **A generator command** (`zenarch new adapter <name>`) that writes that folder. More code to keep; the folder is needed anyway.
3. **Only a guide.** Too easy to miss a safety part (loopback check, allow-list, redaction).

## Recommendation: option 1 now, option 2 later if volunteers ask
- `templates/adapter/`: `manifest` (declared permissions), `client.ts` (loopback-only read client with timeout and refused redirects), `normalize.ts` (allow-list to `AgentSnapshot`), `plugin.ts` (poll, journal on change, outage and recovery records as P4-054), `fixture.json` (sample events), `adapter.test.ts` (normalizer, loopback refusal, journal on change, outage), `README.md` (the steps, with a checklist of the hard rules that bind an adapter).
- The template is type-checked and its tests run in CI, so it never rots.
- `docs/adapters.md`: the four families, which signals each may read (rule 13), and how to record a redacted fixture.
- Trial: one volunteer, timed, notes filed as an issue; the milestone stays open until a trial under an hour.

## Security under the policy engine and rule 14
The template starts read only and loopback only; a test fails if the client accepts a remote URL. The README lists what an adapter must never do (keys, screen parsing, plugin-to-plugin calls).

## Tests
The template's own tests in CI; a test that the template folder has every file the README names.

## Split
Rows P5-038 to P5-041 in [tasks/phase-5.md](../../tasks/phase-5.md).
