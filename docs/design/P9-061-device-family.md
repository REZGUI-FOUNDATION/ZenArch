# P9-061: the device plugin family

Task [P9-061](../../tasks/phase-9.md), milestone M9-D. Status: design, written 15/12/2026 by the cloud run `phase-9-10`. Safety rules: [P9-060](P9-060-device-safety.md). Board question Q20 waits for the board (see the end).

## Problem
The entity model makes devices and places first-class: "nothing in the core may assume that a resource is an AI agent". Phase 9 adds the first device plugins. They must fit the plugin contract that exists (`src/core/manifest.ts`, isolation of P4-015) and add as little core as possible.

## Options
| Option | Verdict |
|---|---|
| A. A new manifest kind `adapter-device`; devices reported as journal events; the core folds them into a read-only view | **Recommended** |
| B. Devices as agents in the agent register | Refused: a lamp has no task, heartbeat or lead mark |
| C. One core module per protocol (a hub, MQTT, Matter) | Refused: rule 7, and protocols are plugins |

## Recommendation
1. **Manifest.** `kind: "adapter-device"`. `permissions.actions` lists the capability names the plugin may ever carry out; an empty list means read only, and phase 9 starts every plugin read only.
2. **Events** (journal, rebuildable, like session events):
   - `device.seen`: `{ device, plugin, name, kind, room?, capabilities: [{ name, params?, inverse?, safety? }] }`
   - `device.state`: `{ device, attribute, value, unit?, at }` (`at` is the device's time when it gives one)
   - `device.gone`: `{ device, reason }`
   Device ids are `<plugin>/<id>`, at most 120 characters. Kinds: `light`, `switch`, `plug`, `thermostat`, `sensor`, `meter`, `lock`, `door`, `camera`, `network`, `alarm`, `smoke`, `gas`, `water-leak`, `interlock`, `limit`, `vehicle`, `machine`, `other`.
3. **Fold.** `src/core/devices.ts`: pure `foldDevices(events, now)` gives each device its last state per attribute and its age. A device with no signal for 10 minutes is "stale"; one with none ever is "not recorded" with the reason. Values are numbers, booleans or strings of at most 200 characters; anything else is dropped and counted.
4. **Labels.** Device names and states are S1; a camera snapshot is S2 and is taken only when the human opens it in the view (a read, L0, of an image the plugin returns), never on a timer.
5. **Connections** (examples only: a home hub, MQTT, Matter). The plugin speaks the protocol; the core sees events. How far a plugin may reach is Q20.
6. **Official plugins in phase 9.** A fake home plugin for tests (`test/fixtures/plugins/fake-home/`): a lamp, a thermostat, a door contact, a smoke sensor, a meter, a car, with seven days of recorded states. It runs isolated through the plugin host, with no `net` and no `exec`.
7. **Commands down.** An approved action reaches the plugin as `{ device, capability, params, deadline }` through the plugin host, only after the policy engine and P9-060 rule 1. A plugin never calls another plugin (rule 14).

## Files and contracts
| File | Change |
|---|---|
| `src/core/manifest.ts` | `adapter-device` in `PLUGIN_KINDS` |
| `src/core/devices.ts` (new) | event checks, `foldDevices`, `placeOf` |
| `src/server/devices-route.ts` (new) | `GET /api/devices` (read only) |
| `test/fixtures/plugins/fake-home/` (new) | the fake home |

## Limits
- At most 2,000 devices and 50 attributes per device; past them, events are dropped and counted.
- At most 10 events per second per plugin reach the journal; the rest are folded in memory and counted.

## Board question Q20 (waits)
The recommended answer (loopback and one hub the user names) needs a hub token in practice [TO VERIFY per hub], and rule 4 forbids storing one. Like Q3 of phase 6, that loosens a hard rule, so the standing answer does not cover it. P9-064 stays with the board; the contract, the fold and the fake home do not wait.

## Tests
- A manifest of kind `adapter-device` parses; one that provides a reserved service does not.
- The fold of the fake home's week: last states, stale after 10 minutes, malformed values dropped and counted.
- A device event cannot act: the bus has no handler that turns `device.state` into a command.

## Split
P9-062 (kind, events, fold), P9-073 (fake home), P9-075 (read-only route), then P9-065 and P9-066.
