// A fake home for tests (task P9-073): six devices and seven days of hourly states, made up and repeatable.
// It touches no real device, opens no connection and starts no program. Each state carries its time in `at`.
const HOUR = 3_600_000;
const DEVICES = [
  { device: "fake-home/lamp", kind: "light", name: "Living room lamp", room: "Living room", capabilities: [{ name: "turn_on", inverse: "turn_off" }, { name: "turn_off", inverse: "turn_on" }] },
  { device: "fake-home/thermostat", kind: "thermostat", name: "Hall thermostat", room: "Hall", capabilities: [{ name: "set_target" }] },
  { device: "fake-home/door", kind: "door", name: "Front door contact", room: "Hall", capabilities: [] },
  { device: "fake-home/smoke", kind: "smoke", name: "Kitchen smoke sensor", room: "Kitchen", capabilities: [{ name: "silence" }] },
  { device: "fake-home/meter", kind: "meter", name: "Power meter", room: "Garage", capabilities: [] },
  { device: "fake-home/car", kind: "vehicle", name: "Car", capabilities: [] },
];

// The states of hour h (0 = seven days before the end): plain arithmetic, so every run is the same.
function statesAt(h) {
  const hourOfDay = h % 24;
  return [
    ["lamp", "on", hourOfDay >= 18 && hourOfDay < 23],
    ["thermostat", "temperature", Math.round((19 + 2 * Math.sin((hourOfDay / 24) * 2 * Math.PI)) * 10) / 10, "C"],
    ["door", "open", hourOfDay === 8 || hourOfDay === 18],
    ["smoke", "alarm", false],
    ["meter", "energy", Math.round(h * 0.42 * 100) / 100, "kWh"],
    ["car", "charge", 40 + (h % 60), "%"],
  ];
}

export default {
  async activate(ctx) {
    const end = Date.parse(ctx.options.end ?? "2026-12-15T00:00:00.000Z");
    const start = end - 7 * 24 * HOUR;
    for (const d of DEVICES) await ctx.emit({ name: "device.seen" }, { ...d, at: new Date(start).toISOString() });
    for (let h = 0; h <= 7 * 24; h++) {
      const at = new Date(start + h * HOUR).toISOString();
      for (const [id, attribute, value, unit] of statesAt(h)) {
        await ctx.emit({ name: "device.state" }, { device: `fake-home/${id}`, attribute, value, ...(unit ? { unit } : {}), at });
      }
    }
    await ctx.emit({ name: "device.done" }, {});
  },
};
