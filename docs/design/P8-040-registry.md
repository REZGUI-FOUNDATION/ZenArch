# P8-040: open plugin registry, entries, badges and install

Task [P8-040](../../tasks/phase-8.md), milestone M8-C. Status: design, written 15/12/2026 by the phase 8 cloud run. Board question: [Q14](BOARD_QUESTIONS_P6_P10.md).

## Problem
Community plugins can be built against the contract today, but a user finds and installs them only by hand. Milestone M8-C asks for an open registry, the adoption path (community, checked, recommended, official), four sectors and a user install. Popularity may use voluntary signals only (rule 5).

## Answer (Q14)
Recommended A, taken by the board's standing answer: one index file in a public Git repository of the project, read on demand, entries added by pull request, no account and no tracking. [TO COMPLETE] by the board: the repository's name; creating it is a repository setting, so it stays with the board. Until it exists, the tests use a fixture index and the user may add any index address by hand (the Radar source list, P8-020).

## The index
One JSON file, `index.json`, at most 4 MiB:

```json
{ "v": 1, "updated": "2026-12-15", "entries": [ {
  "name": "zenarch-plugin-example", "version": "1.2.0",
  "kind": "adapter-orchestrator", "sector": "intelligence",
  "summary": "Reads the status of an example agent company.",
  "homepage": "https://example.org/plugin",
  "tarball": "https://registry.npmjs.org/zenarch-plugin-example/-/zenarch-plugin-example-1.2.0.tgz",
  "sha256": "<64 hex>", "license": "MIT",
  "permissions": { "fs": [], "net": ["https://example.org (GET)"], "exec": [], "actions": [] },
  "sensitivity": "S1", "badge": "community", "author": "<name or handle>", "added": "2026-12-15"
} ] }
```

- `kind` is one of `PLUGIN_KINDS` (`src/core/manifest.ts`). `sector` is one of `intelligence`, `digital`, `infrastructure-data`, `physical` (ENTITY-MODEL section 2). The screen sorts by them; it never grows one tab per sector.
- `tarball` is HTTPS. `sha256` is of the tarball bytes, reviewed in the pull request that adds the entry.
- The parser (P8-042) is pure and strict: unknown fields, a duplicate name and version, a bad hash or an unknown sector refuse the entry, with the reason; the other entries still load.

## Badges (P8-044)
| Badge | Set by | Means |
|---|---|---|
| community | anyone, by pull request | listed, nothing more |
| checked | a maintainer, after the plugin check and a license read | the report passed for this exact `sha256` |
| recommended | a maintainer, from voluntary signals in the open (stars, issues, roadmap requests) | never from install counts: ZenArch counts nothing |
| official | the project, with the author's consent, MIT | maintained here, author credited |

A badge belongs to one version. A new version starts at community until it is checked again.

## Install (P8-043)
1. The human picks an entry. The screen shows its permissions, sensitivity, license and badge first.
2. ZenArch fetches the tarball through `fetchListed` (P8-020: the tarball's host only), at most 20 MiB.
3. The sha256 must equal the entry, or the install stops.
4. The tarball is unpacked by our own small reader (gzip from `node:zlib`, tar headers read by us) into `<home>/plugins/registry/<name>-<sha256 prefix>/`. Links, absolute paths and `..` are refused.
5. The plugin check runs (`checkPlugin`, P4-018). The manifest's permissions must equal the entry's, or the install stops: the screen never shows one list and runs another.
6. The human accepts the report; `acceptPlugin` (P4-020) writes the lock and keeps the copy; rollback (P4-022) works as for any plugin. The plugin then runs isolated (P4-015).
7. Every step is one audit entry. The fetch is an action of kind `fetch-web`; the accept is the existing audited accept.

Nothing runs from the package before the accept: no npm, no install scripts (the check refuses them).

## Limits
- No signature in v1: trust is HTTPS to the index, a reviewed `sha256` and the human's accept. Signed entries are a later row.
- The index is fetched only when the human opens the registry and asks to refresh; the last copy is kept in `<home>/registry-cache/index.json`.

## Files
| File | Role | Row |
|---|---|---|
| `src/core/registry-index.ts` | parse and check the index (pure) | P8-042 |
| `src/core/registry-badges.ts` | badge rules and labels (pure) | P8-044 |
| `src/core/tar-read.ts` | the small tar reader, refusing unsafe paths | new row P8-050 |
| `src/core/registry-install.ts` | fetch, hash, unpack, check, hand to accept | P8-043 |

## Tests
- Parser: each bad field is refused with its reason; a good entry passes.
- Install: a wrong hash stops; a tar with `../x` or a link is refused; permissions that differ from the entry stop; the milestone test (P8-048) installs and rolls back a fixture plugin served on `127.0.0.1`.

## Split
P8-043 would pass 200 lines with the tar reader inside. The reader is a new row, P8-050, needing P8-040. P8-043 then also needs P8-050, P8-026 (`fetchListed`) and P3-040 (`requestAction`, another run).
