// The ZenArch check in the chat (P6-134): the message that ZenArch wrote itself (`from: "zenarch"`, `data.rows`), drawn in plain
// words in the language of the screen, and the starter questions. Pure. The rows are made by the server from real checks.
import type { ChatMessage } from "./chat.ts";
import type { CheckRow } from "./connect-steps.ts";
import type { Key, T } from "./i18n.ts";

export type RowState = CheckRow["state"];
const STATES: readonly string[] = ["ok", "weak", "broken", "off"];

/** The rows of a message that ZenArch wrote as a check; undefined for any other message. */
export function checkOf(m: ChatMessage): CheckRow[] | undefined {
  if (m.from !== "zenarch") return undefined;
  const d = m.data;
  if (typeof d !== "object" || d === null || (d as { kind?: unknown }).kind !== "check") return undefined;
  const rows = (d as { rows?: unknown }).rows;
  if (!Array.isArray(rows)) return undefined;
  return rows.flatMap((r): CheckRow[] => {
    const o = r as Partial<CheckRow> | null;
    return o !== null && typeof o === "object" && typeof o.id === "string" && typeof o.state === "string" && STATES.includes(o.state)
      ? [{ id: o.id, state: o.state, ...(typeof o.more === "string" ? { more: o.more } : {}) }] : [];
  });
}

export interface Shown { id: string; label: string; dot: RowState; text: string }

const LABELS = ["gateway", "model", "server", "sensors", "disk", "claude-code"];

/** The server's short English words, put into the language of the screen. A word it does not know is shown as it is. */
export function moreText(more: string | undefined, t: T): string | undefined {
  if (more === undefined) return undefined;
  const auto = /^automatic \((.+)\)$/.exec(more);
  if (auto) return t("cs.more.automatic", { model: auto[1] ?? "" });
  const free = /^(\d+) MB free$/.exec(more);
  if (free) return t("cs.more.free", { n: free[1] ?? "" });
  const fell = /^(.+) \(the first choice did not answer\)$/.exec(more);
  if (fell) return t("cs.more.fellback", { model: fell[1] ?? "" });
  if (more === "not checked") return t("cs.more.notchecked");
  if (more === "optional") return t("cs.more.optional");
  return more;
}

/** One line for each row. The sensors belong to Claude Code: while it is off they are "optional", never a fault. */
export function shownRows(rows: readonly CheckRow[], t: T): Shown[] {
  const claudeOff = (rows.find((r) => r.id === "claude-code")?.state ?? "off") === "off";
  return rows.filter((r) => LABELS.includes(r.id)).map((r) => {
    const optional = r.id === "sensors" && claudeOff && r.state !== "ok";
    const dot: RowState = optional ? "off" : r.state;
    const text = optional ? t("cs.more.optional") : (moreText(r.more, t) ?? t(`cs.state.${r.state}` as Key));
    return { id: r.id, label: t(`cs.row.${r.id}` as Key), dot, text };
  });
}

/** True when nothing that matters is weak or broken (off is not a fault). */
export const allWell = (rows: readonly CheckRow[], t: T): boolean => shownRows(rows, t).every((r) => r.dot === "ok" || r.dot === "off");

/** Claude Code is connected when the check says so. */
export const claudeOn = (rows: readonly CheckRow[] | undefined): boolean => rows?.find((r) => r.id === "claude-code")?.state === "ok";

/** The three starter questions, only while the person has said nothing in this thread. The second one depends on Claude Code. */
export function starters(messages: readonly Pick<ChatMessage, "dir">[], claude: boolean): Key[] {
  if (messages.some((m) => m.dir === "in")) return [];
  return ["cs.starter.what", claude ? "cs.starter.needs" : "cs.starter.claude", "cs.starter.task"];
}
