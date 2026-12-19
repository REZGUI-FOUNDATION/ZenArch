// The cost of a session in one voice on every page (P6-163). On a subscription there is no per-token bill, so a
// session reads "—" (with the reason on hover), never "about $0.00". The status line saves `rate_limits` for
// subscriptions only (docs/design/P4-006-budgets-secret-check.md), so a recorded quota marks a subscription. Pure.
import type { SitrepSession } from "./api.ts";
import type { T } from "./i18n.ts";

export const NO_COST = "—";

export function costCell(cost: SitrepSession["cost"], subscription: boolean, t: T): { text: string; why?: string } {
  if (subscription) return { text: NO_COST, why: t("quota.costWhy") };
  if (cost === undefined) return { text: NO_COST };
  return cost.recorded ? { text: t("cost.estimate", { value: cost.value.toFixed(2) }), why: t("cost.estimateNote") } : { text: NO_COST, why: cost.reason };
}
