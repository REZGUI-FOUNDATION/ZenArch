# Phase 8: Headquarters and marketplace (after 1.0)

The Second Brain, the Radar, the open plugin registry with its adoption path and SDK, and ready-made profiles with an onboarding wizard. Scope and exit condition: [ROADMAP.md](../ROADMAP.md), phase 8. Milestones: [docs/roadmap/phase-8.md](../docs/roadmap/phase-8.md). Rules and columns: [README.md](README.md). Board questions: [BOARD_QUESTIONS_P6_P10.md](../docs/design/BOARD_QUESTIONS_P6_P10.md).

Exit condition: a user shapes ZenArch with a profile and a community plugin, without a developer.

Rows are coarse: they are split again when phase 7 ends. A build row stays `design` until its design row is done. Rules that bind this phase: no telemetry, so popularity comes only from voluntary signals (rule 5); ZenArch never thinks, so "self-learning" means proposals by plain rules that the human accepts (intent list); the plugin API is drawn from real adapters (ROADMAP rule 10); a plugin is checked, locked and accepted by the human before it runs (P4-018, P4-020); a profile never lowers a fixed floor or touches the deny list.

## A. Second Brain (M8-A)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P8-001 | Second Brain: Markdown notes an Obsidian vault can open ([TO VERIFY] which note features we keep: front matter, wiki links), where they live, a source on every fact, undo | design | ✅ done | any | - | [design](../docs/design/P8-001-second-brain.md) |
| P8-002 | Self-learning: what ZenArch may propose from the journal and the audit by rules, never applied without the human, one-click undo | design | ✅ done | any | - | [design](../docs/design/P8-002-self-learning.md) |
| P8-003 | Core: memory notes with front matter (source, time, author kind): our own small reader and printer, pure | feat | ✅ done | any | P8-001 | [design](../docs/design/P8-001-second-brain.md), [Q11](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P8-004 | Core: a fact with no source is refused; each fact links its journal line, audit entry, receipt or web address (pure check) | feat | 🟢 ready | any | P8-001 | [design](../docs/design/P8-001-second-brain.md) |
| P8-005 | Core: memory changes are actions through the policy engine; an agent writes only through `requestAction`, audited | feat | 🟢 ready | any | P8-012, P3-040 | [design](../docs/design/P8-001-second-brain.md) |
| P8-006 | Core: undo of a memory change from its audit entry, one click, the previous note restored | feat | 🟢 ready | any | P8-005 | [design](../docs/design/P8-001-second-brain.md) |
| P8-007 | Core: proposals by rules (for example "you always allow this in this project: make it a rule?"), shown as a card, never applied alone (board Q12) | feat | 🟢 ready | any | P8-002, P4-034 | [design](../docs/design/P8-002-self-learning.md), [Q12](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P8-008 | UI: memory browser and the graph of notes and resources (ENTITY-MODEL section 5) | feat | 🟢 ready | any | P8-004 | [design](../docs/design/P8-001-second-brain.md) |
| P8-009 | Test: every fact traced to its source, a fact with none refused, undo restores the note (milestone M8-A) | test | 🟢 ready | any | P8-004, P8-006 | [design](../docs/design/P8-001-second-brain.md) |
| P8-010 | Docs: `docs/second-brain.md` (the folder, sources, proposals, undo) | docs | 🟢 ready | any | P8-009 | [design](../docs/design/P8-001-second-brain.md) |
| P8-011 | UI: proposals card in Needs you, with accept, dismiss and undo through `requestAction` | feat | 🟢 ready | any | P8-007, P3-040 | [design](../docs/design/P8-002-self-learning.md) |
| P8-012 | Core: the memory folder setting (Q11: a folder the user picks), read and write only under its `ZenArch/` subfolder, never over a human edit | feat | 🟢 ready | any | P8-003 | [design](../docs/design/P8-001-second-brain.md), [Q11](../docs/design/BOARD_QUESTIONS_P6_P10.md) |

## B. Radar (M8-B)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P8-020 | Radar: which sources, who starts a scan and how often, what is sent (nothing about the user), what a finding holds | design | ✅ done | any | - | [design](../docs/design/P8-020-radar.md) |
| P8-021 | Core: the Radar source list in the control state, human source only, audited | feat | 🟢 ready | any | P8-020 | [design](../docs/design/P8-020-radar.md) |
| P8-022 | Plugin: Radar fetcher, isolated, network only to the listed hosts, started as the board picks (Q13) | feat | 🟢 ready | any | P8-021, P4-015, P8-026, P3-040 | [design](../docs/design/P8-020-radar.md), [Q13](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P8-023 | Core: a found tool becomes a candidate in the registry list, sorted by family and sector, never installed by the Radar | feat | 🟢 ready | any | P8-022, P8-042 | [design](../docs/design/P8-020-radar.md) |
| P8-024 | Test: a new tool from a fixture source reaches the registry list (milestone M8-B) | test | 🟢 ready | any | P8-023 | [design](../docs/design/P8-020-radar.md) |
| P8-025 | Docs: `docs/radar.md` (sources, what leaves the PC, how to turn it off) | docs | 🟢 ready | any | P8-024 | [design](../docs/design/P8-020-radar.md) |
| P8-026 | Core: `fetchListed`, a fetch that refuses any host not on the list, before each request and each redirect, with size and time caps | feat | 🟢 ready | any | P8-020 | [design](../docs/design/P8-020-radar.md) |

## C. Plugin registry (M8-C)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P8-040 | Open registry: where the index lives, what an entry holds (name, family, sector, version, sha256, license, permissions, badge), how a user installs from it | design | ✅ done | any | - | [design](../docs/design/P8-040-registry.md) |
| P8-041 | Plugin SDK v1 drawn from the real adapters, the contract's versioning, and the slot for generated UI cards | design | ✅ done | any | - | [design](../docs/design/P8-041-sdk.md) |
| P8-042 | Core: registry index reader with the four sectors (pure parse and check) | feat | 🟢 ready | any | P8-040 | [design](../docs/design/P8-040-registry.md) |
| P8-043 | Install from the registry: fetch, plugin check, lock, the human accepts, rollback copy kept (board Q14) | feat | 🟢 ready | any | P8-042, P4-018, P4-020, P4-022, P8-050, P8-026, P3-040 | [design](../docs/design/P8-040-registry.md), [Q14](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P8-044 | The adoption path badges (community, checked, recommended, official) read from the index; no telemetry | feat | 🟢 ready | any | P8-042 | [design](../docs/design/P8-040-registry.md) |
| P8-045 | SDK: types and helpers of the plugin contract, versioned, built from the adapter template | feat | 🟢 ready | any | P8-041, P5-038 | [design](../docs/design/P8-041-sdk.md) |
| P8-046 | UI cards from plugins: a declarative card format drawn by the core, no plugin script in the page (board Q15) | feat | 🟢 ready | any | P8-041 | [design](../docs/design/P8-041-sdk.md), [Q15](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P8-047 | UI: registry view: search by sector and badge, permissions shown before install | feat | 🟢 ready | any | P8-042 | [design](../docs/design/P8-040-registry.md) |
| P8-048 | Test: a community plugin from a fixture registry installed by a user and rolled back (milestone M8-C) | test | 🟢 ready | any | P8-043, P8-047 | [design](../docs/design/P8-040-registry.md) |
| P8-049 | Docs: `docs/registry.md` and `docs/sdk.md` | docs | 🟢 ready | any | P8-048, P8-045 | [design](../docs/design/P8-040-registry.md), [design](../docs/design/P8-041-sdk.md) |
| P8-050 | Core: a small tar reader for registry packages (gzip from `node:zlib`), refusing links, absolute paths and `..` | feat | 🟢 ready | any | P8-040 | [design](../docs/design/P8-040-registry.md) |
| P8-051 | UI: draw a checked plugin card; its action element sends through `requestAction` | feat | 🟢 ready | any | P8-046, P3-040 | [design](../docs/design/P8-041-sdk.md) |

## D. Profiles and onboarding (M8-D)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P8-060 | Profiles and domain packs: what a profile holds (tabs, plugins, autonomy within the floors, attention levels, advanced modes), never a secret | design | ✅ done | any | - | [design](../docs/design/P8-060-profiles.md) |
| P8-061 | Onboarding wizard for a non-developer: its questions, the profile pick, the first tools through the install wizard | design | ✅ done | any | - | [design](../docs/design/P8-061-onboarding.md) |
| P8-062 | Core: profile format and its check; a profile never lowers a fixed floor or touches the deny list | feat | 🟢 ready | any | P8-060, P4-033 | [design](../docs/design/P8-060-profiles.md) |
| P8-063 | Core: the diff of a profile as a list of shown changes, and the undo snapshot (pure) | feat | 🟢 ready | any | P8-062 | [design](../docs/design/P8-060-profiles.md) |
| P8-064 | Ready-made profiles and domain packs: "Careful", "Solo developer" and "Agent company" (board Q26) | feat | 🟢 ready | any | P8-062 | [design](../docs/design/P8-060-profiles.md), [Q26](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P8-065 | UI: onboarding wizard, built on the install wizard | feat | 🟢 ready | any | P8-061, P8-068, P8-069, P5-037 | [design](../docs/design/P8-061-onboarding.md) |
| P8-066 | Test: a fixture user picks a profile and a community plugin and gets a working cockpit with no developer step (milestone M8-D) | test | 🟢 ready | any | P8-065, P8-048 | [design](../docs/design/P8-061-onboarding.md) |
| P8-067 | Docs: `docs/profiles.md` and the onboarding guide | docs | 🟢 ready | any | P8-066 | [design](../docs/design/P8-060-profiles.md), [design](../docs/design/P8-061-onboarding.md) |
| P8-068 | Core: onboarding answers to a profile (pure) and the "seen" state of the wizard | feat | 🟢 ready | any | P8-061, P8-062 | [design](../docs/design/P8-061-onboarding.md) |
| P8-069 | Core: apply the confirmed lines of a profile through `requestAction`, audited, with undo | feat | 🟢 ready | any | P8-063, P3-040 | [design](../docs/design/P8-060-profiles.md) |

## E. Phase exit (M8-E)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P8-080 | A non-developer shapes ZenArch with a profile and a community plugin, alone (exit condition) | test | 🙋 board | board | P8-066 | - |
| P8-081 | Release of phase 8: changelog, notes, package (version number: board) | chore | 🙋 board | board | P8-080 | - |
