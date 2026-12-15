# P8-060: profiles and domain packs

Task [P8-060](../../tasks/phase-8.md), milestone M8-D. Status: design, written 15/12/2026 by the phase 8 cloud run.

## Problem
A non-developer should get a cockpit that fits their work without editing settings one by one. A profile is a named set of choices, applied in one step, shown first, undone in one click. It must never weaken a protection.

## What a profile holds
One JSON file, at most 64 KiB:

```json
{ "v": 1, "id": "solo-coder", "name": "Solo developer",
  "summary": "One person, a few coding agents.",
  "level": "seat",
  "tabs": { "off": ["quota"] },
  "plugins": [ { "name": "zenarch-plugin-example", "version": "1.2.0", "from": "registry" } ],
  "autonomy": [ { "kind": "edit-project-files", "decision": "allow" } ],
  "attention": { "quietHours": null },
  "advanced": [] }
```

| Part | Meaning | Limit |
|---|---|---|
| `level` | one of the three levels of `docs/ui.md`, by the page's ids: `seat` (Central Command), `ops`, `hq` | default `seat` |
| `tabs.off` | tabs turned off (every tab can be turned off, `docs/ui.md`), except Settings: the profile's undo lives there | known tab ids only |
| `plugins` | plugins to propose for install; each still goes through the registry install and the human's accept (P8-043) | at most 20 |
| `autonomy` | autonomy rules (P4-033 shape) | see the check |
| `attention` | quiet hours and which levels notify (P2-090) | Critical can never be silenced |
| `advanced` | advanced modes turned on, from a fixed list | known ids only |

**Never in a profile:** a secret, a key, a token, an address of a model gateway, a hook, a path outside the ZenArch home, a deny-list entry, godmode.

## The check (P8-062, pure)
- Strict shape: unknown fields refuse the profile.
- Autonomy: a rule for a kind with a floor (`FLOORS` in `src/core/autonomy.ts`) may only be at or above it; a rule `allow` for `spend` or any L3 kind is refused. A profile may make things stricter freely.
- The deny lists are out of reach: the format has no field for them.
- The secret scanner (`src/sensors/secrets.mjs`) runs over the file; a hit refuses it.

## Apply (P8-063)
1. The core computes the **diff** between the current state and the profile: one line per change ("turn off the Cost tab", "allow file edits in trusted projects").
2. The human sees every line and confirms once. Nothing applies before.
3. Each line is an action through `requestAction` (P3-040); autonomy changes ask by their floor, so the confirmation is that answer.
4. Before applying, the previous values are kept in the control document `profile-undo.json`. **Undo** applies that snapshot back, as one more confirmed, audited step. One step of undo is kept.
5. Plugins are not installed by the apply: each appears as a registry install the human starts.
6. UI parts (level, tabs) are stored in the control document `profile.json`; the page reads it once and copies it to its own preferences, which the user may change later.

## Domain packs
A domain pack is a plugin of kind `domain-pack` (already in `PLUGIN_KINDS`): a folder `profiles/` with one or more profiles and, if needed, install wizard recipes (P5-005). It is checked, locked and accepted like any plugin, and it runs no code: a domain pack with a main file is refused.

## Ready-made profiles (P8-064)
Board question Q26. Recommended: three to start, each one with its test and each one passing the check: "Careful" (everything asks; the default the wizard offers first), "Solo developer" (file edits in trusted projects run alone), "Agent company" (adds the agent company view, everything else asks). A "Home observer" profile waits for phase 9.

## Files
| File | Role | Row |
|---|---|---|
| `src/core/profile.ts` | format and check (pure) | P8-062 |
| `src/core/profile-diff.ts` | the diff and the undo snapshot (pure) | P8-063 |
| `src/core/profile-apply.ts` | apply the confirmed lines through `requestAction`, and undo | new row P8-069 |
| `profiles/*.json` | the ready-made profiles | P8-064 |

## Split
P8-063 keeps the pure diff and the snapshot, so it needs no action path. Applying and undoing through `requestAction` is a new row, P8-069, needing P8-063 and P3-040 (another run). P8-064 picks the ready-made profiles: board question Q26.

## Tests
- A profile that lowers a floor, allows `spend`, carries a secret or an unknown field is refused.
- Apply shows the diff, writes nothing before the confirmation, and undo restores the earlier values.
- A domain pack with a main file is refused.
