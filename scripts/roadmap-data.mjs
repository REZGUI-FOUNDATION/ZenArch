// The numbers of the roadmap page (site/roadmap.html), made from the task board so nobody types them.
// Usage: node scripts/roadmap-data.mjs [out.json]   (prints the JSON when no file is given)
// The Pages workflow writes _site/roadmap.json with it; the page shows no number when the file is missing.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deriveStatus, loadMilestones, loadTasks, tasksOf } from "./tasks.mjs";

const phaseOf = (id) => Number(id.slice(1, id.indexOf("-")));

/** Tasks and milestones per phase: done, ready and total, and each milestone with its derived status. Pure. */
export function roadmapData(rows, ms, generated = new Date().toISOString()) {
  const phases = {};
  const at = (p) => (phases[p] ??= { tasks: { done: 0, ready: 0, total: 0 }, milestones: [] });
  for (const r of rows) {
    const t = at(phaseOf(r.id)).tasks;
    t.total++;
    if (r.status === "done") t.done++;
    if (r.status === "ready") t.ready++;
  }
  for (const m of [...ms].sort((a, b) => phaseOf(a.id) - phaseOf(b.id))) {
    const { found } = tasksOf(m.tasks, rows);
    at(phaseOf(m.id)).milestones.push({ id: m.id, title: m.title.replace(/`/g, ""), status: deriveStatus(found) ?? m.status, done: found.filter((r) => r.status === "done").length, total: found.length });
  }
  return { generated, source: "node scripts/roadmap-data.mjs (tasks/*.md and docs/roadmap/*.md)", phases };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const data = roadmapData(loadTasks(path.join(root, "tasks")), loadMilestones(path.join(root, "docs", "roadmap")));
  const text = `${JSON.stringify(data)}\n`;
  if (process.argv[2]) writeFileSync(process.argv[2], text);
  else process.stdout.write(text);
}
