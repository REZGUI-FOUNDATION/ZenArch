// The small sign under the title in the top bar (P6-109): only when a part is weak or broken, or a repair waits. It opens the Health page.
import { signOf } from "../lib/health.ts";
import type { Health } from "../lib/health.ts";
import type { T } from "../lib/i18n.ts";
import { Shape } from "./Status.tsx";

export function HealthSign({ health, t }: { health: Health | undefined; t: T }) {
  const sign = signOf(health);
  if (sign === undefined) return null;
  return (
    <a href="#health" title={t("health.sign.open")} className="flex items-center gap-1.5 whitespace-nowrap underline underline-offset-2 hover:text-torii">
      <Shape kind={sign === "waiting" ? "needs" : "stuck"} />{t(`health.sign.${sign}`)}
    </a>
  );
}
