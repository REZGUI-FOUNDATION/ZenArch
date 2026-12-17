// What a panel shows when it throws (P6-141). One code for every panel, ZEN-UI-01 of the table of problems; the panel is
// named by its tab id, never by the message of the error (a message can hold a path). Pure.
export const PANEL_CODE = "ZEN-UI-01";

export interface Fallback { code: string; panel: string }

/** The state of a boundary that caught an error in `panel`. */
export const fallbackOf = (panel: string): Fallback => ({ code: PANEL_CODE, panel: /^[a-z][a-z-]{0,23}$/.test(panel) ? panel : "panel" });

/** The line for the browser console: code, panel and the kind of error, no message. */
export const consoleLine = (f: Fallback, error: unknown): string => `${f.code} panel=${f.panel} ${error instanceof Error ? error.name : "NonError"}`;
