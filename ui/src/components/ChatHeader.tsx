// Header of the conversation (#142): who you talk to. The working folder, "Open folder" and "Copy path"
// live in the project menu under the box (P1-041), so the folder shows in one place only.
import type { T } from "../lib/i18n.ts";

export function ChatHeader({ title }: { t: T; title: string }) {
  return (
    <header className="border-b border-hairline px-3 py-1">
      <div className="flex min-h-10 items-center gap-2">
        <h3 className="shrink-0 text-sm font-medium">{title}</h3>
      </div>
    </header>
  );
}
