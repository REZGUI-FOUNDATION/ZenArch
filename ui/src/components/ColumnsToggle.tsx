// "All columns" (P6-163): shown only when the table's page is narrow (styles.css, .fit-table). Pressed, the columns that
// fold away in a narrow page come back and the table scrolls sideways. A plain toggle, no motion.
import type { T } from "../lib/i18n.ts";

export function ColumnsToggle({ on, onChange, t }: { on: boolean; onChange: (on: boolean) => void; t: T }) {
  return (
    <label className="cols-toggle flex items-center gap-2 text-sm">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-ink" />
      {t("cols.all")}
    </label>
  );
}
