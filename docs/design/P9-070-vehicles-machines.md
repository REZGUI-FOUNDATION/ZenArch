# P9-070: vehicles and machines, read only

Task [P9-070](../../tasks/phase-9.md), milestone M9-D. Status: design, written 15/12/2026 by the cloud run `phase-9-10`. Builds on [P9-060](P9-060-device-safety.md) and [P9-061](P9-061-device-family.md).

## Problem
A car, a drone or a machine tool can hurt someone when it moves. ROADMAP.md lists them as device plugins: "read first; actions at L3 with approval; safety-critical control stays in the device". In phase 9 they stay read only.

## Recommendation
1. **Read only, enforced at load.** In phase 9 a plugin that reports a device of kind `vehicle` or `machine` with any capability has that `device.seen` refused, with "vehicles and machines are read only in this phase". Its other devices are not affected.
2. **What may be read.** State only: location as the plugin gives it, battery or fuel, charge state, doors, faults, running or stopped, counters. Location is S2 and is never sent.
3. **L4 stays.** Every capability of a vehicle or a machine is L4 in the device level table (P9-060), so even a future phase that lifts rule 1 above cannot lower motion below L4.
4. **No row for actions.** A later phase may add actions within the device's own limits (for example starting a charge) after its own design and a board decision.

## Files and contracts
| File | Change |
|---|---|
| `src/core/devices.ts` | `checkDeviceSeen` refuses capabilities on `vehicle` and `machine` |

## Tests
- A fake car with a `lock` capability is refused at `device.seen`; its read-only twin with no capability is kept.
- The fake home's car reports battery and location, both shown, location labelled S2.

## Split
Part of P9-062 (one check and two tests). No new row.
