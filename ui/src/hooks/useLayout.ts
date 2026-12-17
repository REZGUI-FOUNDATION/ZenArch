// The Headquarters layout, kept in this browser; a change is saved at once.
import { useEffect, useState } from "react";
import { LAYOUT_KEY, PANELS, parseOrder } from "../lib/layout.ts";
import type { PanelId } from "../lib/layout.ts";

export function useLayout(): [PanelId[], (next: PanelId[]) => void, () => void] {
  const [order, setOrder] = useState<PanelId[]>(() => {
    try {
      return parseOrder(localStorage.getItem(LAYOUT_KEY));
    } catch {
      return [...PANELS];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(order));
    } catch {
      // silent: storage blocked: the layout holds until the page closes
    }
  }, [order]);
  return [order, setOrder, () => setOrder([...PANELS])];
}
