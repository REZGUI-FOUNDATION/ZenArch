// What headless Claude is doing now (P6-163), read from the same stream-json lines as the reply (claude-headless.ts cites the
// docs): thinking, or the tool it started and one short word of what it works on (a file name, a host, a pattern). The chat
// shows it under the moving mark, so a long run with tools never looks like a stalled one. Pure. Only the main conversation
// counts; a helper's line (`parent_tool_use_id`) says "a helper is working". The target is shown on this PC's page only,
// never logged or stored.

export type Activity =
  | { kind: "thinking" }
  | { kind: "writing" }
  | { kind: "tool"; tool: string; target?: string }
  | { kind: "helper" };

const MAX_TARGET = 60;
const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const cut = (s: string): string => (s.length > MAX_TARGET ? `${s.slice(0, MAX_TARGET - 1)}…` : s);

/** The one short word for a tool's input: the last part of a path, the host of an address, a pattern or a query. Never a command. */
export function targetOf(input: unknown): string | undefined {
  const o = obj(input);
  if (o === undefined) return undefined;
  for (const key of ["file_path", "notebook_path", "path"]) {
    const v = o[key];
    if (typeof v === "string" && v.trim() !== "") {
      const last = v.trim().split(/[\\/]/).filter(Boolean).pop();
      if (last !== undefined) return cut(last);
    }
  }
  const url = o["url"];
  if (typeof url === "string") {
    try {
      return cut(new URL(url).host);
    } catch {
      // silent: an address that does not parse gives no word; the line says "reading a web page" alone
      return undefined;
    }
  }
  for (const key of ["pattern", "query"]) {
    const v = o[key];
    if (typeof v === "string" && v.trim() !== "") return cut(v.trim().replace(/\s+/g, " "));
  }
  return undefined;
}

/** The activity one stdout line shows, or undefined when it shows none (a text piece, a result, an unknown line). */
export function activityOf(line: string): Activity | undefined {
  let v: unknown;
  try {
    v = JSON.parse(line);
  } catch {
    // silent: a line that is not JSON (a warning) is not part of the stream
    return undefined;
  }
  const o = obj(v);
  if (o === undefined) return undefined;
  if (o["parent_tool_use_id"] !== undefined && o["parent_tool_use_id"] !== null) return { kind: "helper" };
  if (o["type"] === "system" && o["subtype"] === "init") return { kind: "thinking" };
  // A tool's result came back: Claude reads it and thinks about the next step.
  if (o["type"] === "user") return { kind: "thinking" };
  if (o["type"] === "stream_event") {
    const e = obj(o["event"]);
    const block = obj(e?.["content_block"]);
    if (e?.["type"] === "content_block_start" && block?.["type"] === "thinking") return { kind: "thinking" };
    if (e?.["type"] === "content_block_start" && block?.["type"] === "tool_use" && typeof block["name"] === "string") return { kind: "tool", tool: block["name"] };
    // The words of the reply are coming: the page shows them, so the line under the mark steps aside.
    if (obj(e?.["delta"])?.["type"] === "text_delta") return { kind: "writing" };
    return undefined;
  }
  if (o["type"] === "assistant") {
    const content = obj(o["message"])?.["content"];
    if (!Array.isArray(content)) return undefined;
    const tool = content.map(obj).find((b) => b?.["type"] === "tool_use" && typeof b["name"] === "string");
    if (tool === undefined) return undefined;
    const target = targetOf(tool["input"]);
    return { kind: "tool", tool: tool["name"] as string, ...(target === undefined ? {} : { target }) };
  }
  return undefined;
}

/** Two activities say the same thing (the stream sends a new one only when it changes, or as a sign of life). */
export const sameActivity = (a: Activity | undefined, b: Activity | undefined): boolean =>
  a !== undefined && b !== undefined && a.kind === b.kind && (a.kind !== "tool" || (b.kind === "tool" && a.tool === b.tool && a.target === b.target));
