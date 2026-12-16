// The newest events from GET /api/activity, read again each time the live picture changes (`version`).
// Shared by the Activity panel and the network map's live links, so the feed is fetched once.
import { useEffect, useState } from "react";
import { parseActivity } from "../lib/activity.ts";
import type { ActivityItem } from "../lib/activity.ts";
import { readOffered } from "../lib/offered.ts";

export function useActivity(version: string): ActivityItem[] | "error" | undefined {
  const [items, setItems] = useState<ActivityItem[] | "error">();
  useEffect(() => {
    let alive = true;
    readOffered("/api/activity")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((v: unknown) => alive && setItems(parseActivity(v) ?? "error"), () => alive && setItems("error"));
    return () => { alive = false; };
  }, [version]);
  return items;
}
