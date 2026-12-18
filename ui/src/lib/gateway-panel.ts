// The gateway panel (P5-071): which rows to draw, and (next) which saved gateway is picked first. Pure.
import { localTiles } from "./connect-screen.ts";
import type { Found, Tile } from "./connect-screen.ts";

/** The rows of the panel: OmniRoute and FreeLLMAPI always, then what else was found or saved. Ollama shows only when found. */
export const panelTiles = (rows: readonly Found[] | undefined): Tile[] => localTiles(rows).filter((t) => t.id !== "ollama" || t.dot !== "off");
