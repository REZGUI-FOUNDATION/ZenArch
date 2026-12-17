// The big mark of the connect screen (P6-134): the arc sweeps while ZenArch looks, and each of the three dots takes the state
// of one gateway. Only the sweep's transform moves (styles.css, .wmark); the dots change colour once, not every frame.
import type { Dot } from "../lib/connect-screen.ts";

const FILL: Record<Dot | "on", string> = { ready: "fill-moss", key: "fill-ochre", bad: "fill-torii", off: "fill-hairline", on: "fill-ink" };
/** The first gateway is at the start of the line: the right in a right-to-left page, the left otherwise. */
const X = [5.5, 12, 18.5] as const;

export function BigMark({ dots, seeking, on, rtl, size = 104 }: { dots: readonly Dot[]; seeking: boolean; on: boolean; rtl: boolean; size?: number }) {
  return (
    <span aria-hidden className="wmark mx-auto mb-3 block" data-still={seeking ? undefined : "true"} style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" focusable="false">
        <path d="M3.5 12.5a8.5 8.5 0 0 1 17 0" fill="none" className="wmark-arc stroke-torii" strokeWidth="2.6" strokeLinecap="round" />
        {X.map((_, i) => <circle key={i} cx={X[rtl ? 2 - i : i]} cy={19} r="2.2" className={`transition-colors duration-200 ${FILL[on ? "on" : (dots[i] ?? "off")]}`} />)}
      </svg>
      <span className="wmark-sweep"><span className="wmark-comet" /></span>
    </span>
  );
}
