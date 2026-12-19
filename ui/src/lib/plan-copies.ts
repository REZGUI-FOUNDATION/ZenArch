// Plans that wait for a yes with the same goal as an older waiting plan (P6-163): the list marks them "copy" so the
// person does not accept the same work twice. Nothing is merged or removed; the person decides. Pure.

const norm = (goal: string): string => goal.toLowerCase().replace(/\s+/g, " ").trim();

/** The ids of the copies, from a list in the server's order (newest first): the oldest of each goal is the original. */
export function planCopies(plans: readonly { id: string; goal: string; state: string }[]): Set<string> {
  const seen = new Set<string>();
  const copies = new Set<string>();
  for (const p of [...plans].reverse()) {
    if (p.state !== "proposed") continue;
    const g = norm(p.goal);
    if (g === "") continue;
    if (seen.has(g)) copies.add(p.id);
    else seen.add(g);
  }
  return copies;
}
