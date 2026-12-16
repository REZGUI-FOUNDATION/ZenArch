// The steps a repair may name, each with its level (P6-096). Core code: no setting, lesson or shared repair reaches it.
export type RepairLevel = 0 | 1 | 2 | 3 | 4;
/** `asks`: the human answers each time, also in godmode, because nothing proves that the result is not looser. */
interface Step { level: RepairLevel; asks?: true }

export const STEPS: Readonly<Record<string, Step>> = Object.freeze({
  "adapter.retry": { level: 0 },
  "plugin.start": { level: 1 },
  "index.remove": { level: 2 },
  "audit.segment": { level: 2 },
  "document.own": { level: 2 },
  "document.safe": { level: 2 },
  "document.uncut": { level: 2 },
  "document.restore": { level: 3, asks: true },
  "sensors.restore": { level: 3 },
  "sensors.install": { level: 3, asks: true },
});

export const levelOf = (steps: readonly string[]): RepairLevel =>
  steps.length === 0 ? 4 : (Math.max(...steps.map((s) => (Object.hasOwn(STEPS, s) ? STEPS[s]!.level : 4))) as RepairLevel);
