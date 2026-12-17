// A boundary around one panel (P6-141): a panel that throws shows a small card with its code and one button, and the
// rest of the page goes on. "Reload this panel" draws it again from its start. Only the code is shown, never the message.
import { Component } from "react";
import type { ReactNode } from "react";
import { consoleLine, fallbackOf } from "../lib/boundary.ts";
import type { Fallback } from "../lib/boundary.ts";
import type { T } from "../lib/i18n.ts";

interface Props { panel: string; t: T; children: ReactNode }
interface State { fallback: Fallback | undefined }

export class PanelBoundary extends Component<Props, State> {
  override state: State = { fallback: undefined };
  static getDerivedStateFromError(): State {
    return { fallback: fallbackOf("") };
  }
  override componentDidCatch(error: unknown): void {
    const fallback = fallbackOf(this.props.panel);
    this.setState({ fallback });
    console.error(consoleLine(fallback, error)); // the browser console of this PC only
  }
  override render(): ReactNode {
    const f = this.state.fallback;
    if (f === undefined) return this.props.children;
    const { t } = this.props;
    return (
      <section role="alert" className="problem-card my-4 max-w-xl rounded-xl border border-strong border-s-4 border-s-torii bg-raised px-4 py-3">
        <p className="text-sm font-medium">{t("pn.panel")} <span className="font-normal text-stone">{t("pn.panel.rest")}</span></p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => this.setState({ fallback: undefined })} className="inline-flex min-h-10 items-center rounded-full border border-ink px-3.5 text-sm font-semibold transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100">{t("pn.reload")}</button>
          <bdi dir="ltr" className="text-xs text-stone">{f.code}</bdi>
        </div>
      </section>
    );
  }
}
