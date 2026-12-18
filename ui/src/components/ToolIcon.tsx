// The icon of a product on a tile of the connect screen, for identification only (THIRD_PARTY_NOTICES.md lists each source).
// The files are white marks on a dark plate that is the same in both themes. The letter stays as the fallback: it is what
// shows for a product with no icon, and under an icon that did not load.
import { useState } from "react";

/** Product id -> file in ui/public/tools/. Product names are data here only (AGENTS.md rule 8). */
const FILES: Readonly<Record<string, string>> = {
  claude: "claude.svg", chatgpt: "chatgpt.svg", omniroute: "omniroute.png", freellmapi: "freellmapi.svg", ollama: "ollama.svg",
};
const PLATE = "relative grid size-11 flex-none place-items-center overflow-hidden rounded-[10px] font-sans text-[19px] leading-none font-semibold";

interface Props { id: string; letter: string; /** Only for the letter fallback: a real icon is never dimmed. */ quiet?: boolean; className?: string }

export function ToolIcon({ id, letter, quiet = false, className = "" }: Props) {
  const file = FILES[id];
  const [failed, setFailed] = useState(false);
  const shows = file !== undefined && !failed;
  // A real icon keeps its full colour on its neutral plate whatever the state: "off" is told by the status line under the tile.
  const tone = shows ? "bg-[#1c1a17] text-white" : quiet ? "bg-sunken text-stone" : "bg-ink text-paper";
  return (
    <span aria-hidden className={`${PLATE} ${tone} ${className}`}>
      {letter}
      {shows && <img src={`/tools/${file}`} alt="" width={44} height={44} draggable={false} onError={() => setFailed(true)}
        className={`absolute inset-0 size-full bg-[#1c1a17] ${file.endsWith(".png") ? "p-1.5" : id === "freellmapi" ? "" : "p-2.5"} object-contain`} />}
    </span>
  );
}
