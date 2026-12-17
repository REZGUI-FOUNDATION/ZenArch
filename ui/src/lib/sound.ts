// The browser side of alerts: the focus check and a short beep from the Web Audio API (no audio file).

/** The tab is not in front of the human. */
export function isAway(): boolean {
  return document.visibilityState === "hidden" || !document.hasFocus();
}

let ctx: AudioContext | undefined;

/** One short, gentle beep (about 150 ms). Browsers allow it after a click, so Settings plays one when turned on. */
export function beep(): void {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = ctx.currentTime;
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.06, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.16);
  } catch {
    // silent: no audio available: stay silent
  }
}
