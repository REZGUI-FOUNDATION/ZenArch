// The automatic model (P6-127, design P6-125 part 2). Pure: from the ids a gateway lists, find its own
// automatic routes and pick the model to use. Only ids that are really listed are ever returned.

export type RouteGroup = "auto" | "fusion";
export interface ModelRoute {
  id: string;
  group: RouteGroup;
}

// `auto`, `auto:*`, `auto/*`, `fusion`, `fusion:*`.
const AUTO = /^auto([:/].+)?$/;
const FUSION = /^fusion(:.+)?$/;
/** Ids tried after plain `auto` when a gateway has its own named routes. [TO VERIFY] against each gateway's real list. */
const PREFERRED = ["auto:smart", "auto/best", "auto/smart", "auto:fast", "auto/fast", "auto/coding"];
// Not a chat model: embedding, image, speech, rerank, moderation.
const NOT_CHAT = /embed|image|dall-?e|flux|diffusion|sdxl|whisper|tts|speech|audio|rerank|moderation/i;

/** The gateway's automatic routes that are listed, in the order of the list. */
export function routesOf(models: readonly string[]): ModelRoute[] {
  const out: ModelRoute[] = [];
  for (const id of models) {
    if (AUTO.test(id)) out.push({ id, group: "auto" });
    else if (FUSION.test(id)) out.push({ id, group: "fusion" });
  }
  return out;
}

/** Up to 3 models to try, best first: the last one used (if still listed), `auto`, a preferred route, the first chat model. Never fusion, unless it was the last one used. */
export function candidates(models: readonly string[], last?: string): string[] {
  const listed = new Set(models);
  const routes = routesOf(models).filter((r) => r.group === "auto").map((r) => r.id);
  const order = [
    ...(last !== undefined && listed.has(last) ? [last] : []),
    ...["auto", ...PREFERRED].filter((id) => listed.has(id)),
    ...routes,
    ...models.filter((id) => !NOT_CHAT.test(id) && !FUSION.test(id) && !AUTO.test(id)),
  ];
  return [...new Set(order)].slice(0, 3);
}

/** The model to use, or undefined when the gateway lists nothing usable. */
export function chooseModel(models: readonly string[], last?: string): string | undefined {
  return candidates(models, last)[0];
}
