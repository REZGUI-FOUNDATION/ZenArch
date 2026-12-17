// Tool calls of a model reply in the OpenAI chat format (P6-131): pieces of a streamed call are joined by their
// index, and a whole call (a reply that is not streamed) is added as it is. Pure. The limits keep a model that
// never stops from growing memory.
import type { ToolCall } from "./local-model-client.ts";

export const MAX_CALLS = 8;
export const MAX_ARGS = 16000;
const MAX_NAME = 80;

const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

export class ToolCallBuffer {
  private readonly byIndex = new Map<number, { id: string; name: string; args: string }>();

  /** `tool_calls` of one streamed delta: each item has an `index`; id and name come first, the arguments in pieces. */
  addDelta(items: unknown): void {
    if (!Array.isArray(items)) return;
    items.forEach((raw, position) => {
      const item = obj(raw);
      if (item === undefined) return;
      const index = typeof item["index"] === "number" && Number.isInteger(item["index"]) && item["index"] >= 0 ? item["index"] : position;
      let call = this.byIndex.get(index);
      if (call === undefined) {
        if (this.byIndex.size >= MAX_CALLS) return;
        call = { id: "", name: "", args: "" };
        this.byIndex.set(index, call);
      }
      if (typeof item["id"] === "string" && call.id === "") call.id = item["id"].slice(0, 100);
      const fn = obj(item["function"]);
      // A name may come in pieces; a gateway that repeats the whole name in each piece must not double it.
      if (typeof fn?.["name"] === "string" && fn["name"] !== call.name) call.name = (call.name + fn["name"]).slice(0, MAX_NAME);
      if (typeof fn?.["arguments"] === "string") call.args = (call.args + fn["arguments"]).slice(0, MAX_ARGS);
    });
  }

  /** `message.tool_calls` of a reply that was not streamed. */
  addMessage(items: unknown): void {
    if (!Array.isArray(items)) return;
    items.forEach((raw, i) => {
      const fn = obj(obj(raw)?.["function"]);
      const args = fn?.["arguments"];
      // Some gateways send the arguments as an object, not as text.
      this.addDelta([{ index: i, id: obj(raw)?.["id"], function: { name: fn?.["name"], arguments: typeof args === "string" ? args : args === undefined ? "" : JSON.stringify(args) } }]);
    });
  }

  /** The calls in order of index; one with no name is dropped, one with no id gets `call_<index>`. */
  calls(): ToolCall[] {
    return [...this.byIndex.entries()]
      .sort((a, b) => a[0] - b[0])
      .filter(([, c]) => c.name !== "")
      .map(([index, c]): ToolCall => ({ id: c.id === "" ? `call_${index}` : c.id, type: "function", function: { name: c.name, arguments: c.args } }));
  }
}
