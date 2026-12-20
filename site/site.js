// The only script of the homepage. Without it the pages still work: no copy buttons and no progress numbers.
// Copy buttons: copy the command in the <pre> next to the button.
for (const b of document.querySelectorAll("button.copy")) {
  const pre = b.parentElement.querySelector("pre");
  if (!pre || !navigator.clipboard) continue;
  const label = b.textContent;
  b.hidden = false;
  b.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent.trim());
      b.textContent = b.dataset.copied || "Copied";
      b.dataset.done = "";
    } catch {
      b.textContent = b.dataset.failed || "Select it";
    }
    setTimeout(() => { b.textContent = label; delete b.dataset.done; }, 2000);
  });
}

// Roadmap numbers: only from roadmap.json, written at deploy by scripts/roadmap-data.mjs. Never typed by hand.
const slots = document.querySelectorAll("[data-phase]");
if (slots.length) {
  fetch("roadmap.json", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data || !data.phases) return;
      for (const el of slots) {
        const p = data.phases[el.dataset.phase];
        if (!p || !p.tasks.total) continue;
        const { done, ready, total } = p.tasks;
        el.querySelector(".k-done").textContent = `${done} of ${total} tasks done`;
        el.querySelector(".k-ready").textContent = ready ? `${ready} ready to take` : "";
        const ms = el.querySelector(".ms");
        if (ms) {
          for (const m of p.milestones) {
            const li = document.createElement("li");
            li.textContent = `${m.id} ${m.title}`;
            li.title = m.total ? `${m.status}, ${m.done} of ${m.total} tasks` : m.status;
            if (m.status === "done") li.className = "ok";
            ms.append(li);
          }
        }
        el.hidden = false;
        requestAnimationFrame(() => requestAnimationFrame(() => el.querySelector(".bar i").style.setProperty("--p", String(done / total))));
      }
      const when = document.getElementById("generated");
      if (when && data.generated) { when.textContent = `Numbers made by scripts/roadmap-data.mjs from the task board on ${data.generated.slice(0, 10)}.`; when.hidden = false; }
      const ready = document.getElementById("ready-total");
      if (ready) {
        const n = Object.values(data.phases).reduce((s, p) => s + p.tasks.ready, 0);
        ready.textContent = ` Right now ${n} tasks on the board are ready to take.`;
      }
    })
    .catch(() => {}); // silent: no numbers is the designed fallback
}
