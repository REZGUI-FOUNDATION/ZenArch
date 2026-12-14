// The "Chats" picker (#162): a native select, so keyboard, screen readers and right-to-left work for free.
// It reads its list when it gets focus or the pointer.
import type { T } from "../lib/i18n.ts";

export interface ChatChoice { id: string; label: string }

interface Props { t: T; value: string | undefined; choices: ChatChoice[]; onPick: (id: string) => void; onOpen?: () => void }

export function ChatPicker({ t, value, choices, onPick, onOpen }: Props) {
  const known = value !== undefined && choices.some((c) => c.id === value);
  return (
    <label className="flex items-center gap-2 text-xs text-stone">
      <span>{t("chat.chats")}</span>
      <select aria-label={t("chat.pickChat")} value={known ? value : ""} onChange={(e) => { if (e.target.value !== "") onPick(e.target.value); }}
        onFocus={onOpen} onPointerDown={onOpen}
        className="min-h-10 max-w-56 rounded-md border border-strong bg-paper px-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-torii">
        {!known && <option value="">{choices.length === 0 ? t("chat.noChats") : t("chat.pickChat")}</option>}
        {choices.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
      </select>
    </label>
  );
}
