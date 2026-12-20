// The risk level of a device action (task P9-072, design docs/design/P9-060-device-safety.md, board answer Q19 A
// of 15/12/2026). Pure and table driven, zero dependencies, so a hook and the server run the same code. It never
// lowers anything: L4 is the deny list case D6 (safety-critical control stays with the device's own safety
// system); every other device action is L3, approved by the human each time. A plugin can raise a capability to
// L4 with `safety: true`; nothing lowers one.

/** Device kinds whose whole purpose is safety: any action on them is L4. */
export const SAFETY_KINDS = Object.freeze(["alarm", "smoke", "gas", "water-leak", "interlock", "limit"]);
/** Kinds that move and can hurt someone: any action on them is L4. */
export const MOTION_KINDS = Object.freeze(["vehicle", "machine"]);
/** Words in a capability name that disable, bypass, override, arm or disarm a function: L4 on any device. */
export const SAFETY_WORDS = Object.freeze(["disable", "bypass", "override", "arm", "disarm", "silence", "test"]);

// camelCase and PascalCase are split before lowercasing, so `disableAlarm` holds the word `disable` (#792).
const words = (name) => String(name).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/**
 * The level of one action: `device` is `{ kind }`, `capability` is `{ name, safety? }` as the plugin declared them.
 * Returns `{ level, kind: "device-action", why }`.
 */
export function deviceLevel(device, capability) {
  const kind = device && typeof device.kind === "string" ? device.kind : "other";
  const name = capability && typeof capability.name === "string" ? capability.name : "";
  const result = (level, why) => ({ level, kind: "device-action", why });
  if (SAFETY_KINDS.includes(kind)) return result("L4", `a ${kind} device is a safety function; its own safety system controls it`);
  if (MOTION_KINDS.includes(kind)) return result("L4", `a ${kind} can move; motion stays with its own safety system`);
  const hit = words(name).find((w) => SAFETY_WORDS.includes(w));
  if (hit) return result("L4", `"${hit}" changes a safety function`);
  if (capability && capability.safety === true) return result("L4", "the plugin marks this action as safety-critical");
  if (name === "") return result("L4", "an action with no name is refused");
  return result("L3", "a device action: approval each time, with its effect shown");
}
