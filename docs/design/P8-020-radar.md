# P8-020: Radar, new tools found and sorted

Task [P8-020](../../tasks/phase-8.md), milestone M8-B. Status: design, written 15/12/2026 by the phase 8 cloud run. Board question: [Q13](BOARD_QUESTIONS_P6_P10.md).

## Problem
New agent tools appear every week. The Radar lists them as candidates for the registry, sorted by family and sector, so a user can find them. It fetches from the internet, so it leaves the PC (rule 5), even though it sends nothing about the user.

## Answer (Q13)
Recommended A, taken by the board's standing answer: off by default; the human starts each scan; only the sources on a list the human edits; nothing about the user is sent. No timer, no scan at start.

## Sources
- A control document `<home>/control/radar-sources.json`: `{ v: 1, sources: [{ url, label }] }`. Only the human source changes it; each change is audited (P8-021). It starts **empty**: the official registry index is offered as a one-click suggestion, never added alone.
- A source is an HTTPS address (plain HTTP only on a loopback address, for tests and a local mirror) of a JSON file in the registry index format (P8-040). Other formats (release feeds, search pages) are new rows later, each with its own parser and test.
- At most 20 sources.

## What a scan sends
- One plain `GET` per source: no cookie, no query string, no body, a fixed `user-agent: zenarch-radar` with no version.
- Redirects only to the same host, at most 3. Answer at most 1 MiB, 10 seconds per source; a larger or slower one is skipped with a reason.
- What leaves the PC is stated on the button: "fetches N addresses; sends nothing about you; the sites see your IP address".

## Where the fetch runs
Node's permission model does not limit network access ([plugin-isolation.md](../plugin-isolation.md), "Network"). An isolated plugin could not be held to the listed hosts. So:
- The fetch is one core function, `fetchListed(url, list)`, that refuses any host not on the list before each request and each redirect.
- The Radar is a **bundled** plugin (board Q1 of phase 4: bundled plugins run in the core's process). It asks for a scan through `requestAction` with kind `fetch-web` (level L2 by the policy engine): the human's click is the approval.
- P8-022 builds it this way; the task row's "isolated" means "network only through `fetchListed`", noted in the row when it is built.

## What a finding holds
`{ name, version, family, sector, homepage, source, firstSeen, lastSeen }`, read through the registry parser (P8-042), so a bad entry is refused the same way. Findings are a control log `radar` (append-only, folded by name). A finding is never installed by the Radar (P8-023): it only appears in the registry view as a candidate, labelled with its source.

## Turning it off
"Off" is an empty source list, the default. Clearing the list stops every fetch; findings stay until the human clears them (audited).

## Files
| File | Role | Row |
|---|---|---|
| `src/core/radar-sources.ts` | the source list document, human-only changes | P8-021 |
| `src/core/fetch-listed.ts` | `fetchListed`: host list, redirects, size and time caps | new row P8-026 |
| `src/adapters/radar/plugin.ts` | the bundled plugin: scan on request, findings to the log | P8-022 |
| `src/core/radar-findings.ts` | the findings log and its fold into registry candidates | P8-023 |

## Split
`fetchListed` is shared with the registry install (P8-043), so it is a new row, P8-026, needing P8-020. P8-022 then needs P8-026 and P3-040 (`requestAction`, another run).

## Tests
- A host not on the list is refused, before the request and on a redirect (local test server only).
- Too large, too slow and bad JSON are skipped with a reason.
- A change of the list from an agent source is refused and audited.
- Milestone M8-B (P8-024): a fixture source served on `127.0.0.1` adds a new tool to the registry list.
