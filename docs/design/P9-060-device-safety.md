# P9-060: safety model for devices and places

Task [P9-060](../../tasks/phase-9.md), milestone M9-D. Status: design, written 15/12/2026 by the cloud run `phase-9-10`. Board question Q19 is answered A by the board's standing answer of 15/12/2026. The device family itself is in [P9-061](P9-061-device-family.md).

## Problem
A wrong file edit can be undone; an open door or a thermostat at 35 °C cannot. ZenArch must make a mistake with a device rare, visible and small, and must never stand between a device and its own safety system.

## Options (Q19)
| Option | Verdict |
|---|---|
| A. L4 for any safety function, any motion of a vehicle or machine, anything the device's safety system guards; L3 with approval for ordinary actions within the device's limits | **Recommended, taken** |
| B. All device actions L4 in phase 9 | Fails the exit condition (one approved action) |
| C. The user marks each action L3 or L4 | A wrong mark is too easy; the floor must be fixed |

## The seven rules, as code
1. **Observe first.** A device can take an action only after it has been observed for seven days (first `device.seen` at least 7 × 24 hours before). Before that, an action is refused with "observing: n days left". The human turns actions on **per device kind** in Settings (`devices.json`, human source only, audited `device.change`); every kind starts off.
2. **L4, fixed in the core** (the deny list, case D6). A pure table refuses, in every mode: a capability of a device whose kind is `alarm`, `smoke`, `gas`, `water-leak`, `interlock` or `limit`; any capability of a `vehicle` or a `machine`; and any capability whose name says it disables, bypasses, overrides, arms or disarms (`disable`, `bypass`, `override`, `arm`, `disarm`, `silence`, `test`). A plugin can mark a capability `safety: true` to raise it to L4; nothing lowers it.
3. **L3 for every other action.** Each one asks, in normal mode and in godmode. No autonomy rule, remembered approval or profile lowers it (a floor in `autonomy.ts`, kind `device-action`). "Always allow" is never offered.
4. **The card first.** Device name and room, the action, the desired state ("living room lamp: off -> on"), the effect line and its undo (the inverse capability when the plugin declares one, else "none"), and how long ZenArch waits for the result.
5. **Desired against actual.** An approved command records a desired state with a deadline (default 30 seconds, at most 10 minutes). Each `device.state` is compared with it. Reached: a receipt. Deadline passed: a gap, shown in Needs-you and audited. **Never retried alone**, and never sent late: a command that the plugin could not deliver before its deadline expires.
6. **Digital twin first.** The places view (P9-065) models rooms, devices and their last states, read only. A device not placed in a room cannot take an action.
7. **Fail safe.** ZenArch never sends a heartbeat a device depends on, never holds a device in a state, and keeps no queue of commands to replay after a restart. When ZenArch or a plugin stops, the devices keep their own logic, and the view shows "not recorded: plugin stopped".

## Files and contracts
| File | Change |
|---|---|
| `src/sensors/device-levels.mjs` and `.d.mts` (new) | pure `deviceLevel(device, capability) -> { level, why }`: the L4 table and the L3 default |
| `src/core/autonomy.ts` | action kind `device-action` with the floor `ask` |
| `src/core/device-control.ts` (new) | `devices.json` (kinds turned on), the observe week check, pure `desiredFold(commands, states, now)` |
| policy engine (P2-032) | D6 calls `deviceLevel` (P9-063, with the policy run) |

## Limits
- The table works on the kind and the capability name the plugin reports. A plugin that lies about its device kind is caught only by the plugin check (P4-018) and the human's review; the note on the settings page says so.
- ZenArch is not a safety system and says so on the places view.

## Tests
- Each L4 row refused in normal mode and in godmode; `safety: true` raises, nothing lowers.
- An action on a device observed for 6 days is refused; at 7 days it asks.
- A command whose state never arrives becomes a gap at its deadline and is sent once only.
- After a restart, no command is sent again.

## Split
P9-072 (the level table), P9-074 (device settings and the observe week), P9-063 (D6 in the engine, with the policy run), P9-067 (card), P9-068 (gap report).
