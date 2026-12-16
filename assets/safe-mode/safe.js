// The safe page (P6-094): one language at a time, two buttons, and the way back to the cockpit. No library.
const root = document.documentElement;
const state = document.getElementById("state");
const buttons = [...document.querySelectorAll("button[data-action]")];
const WORDS = {
  starting: ["ZenArch is starting. This page opens it when it is ready.", "ZenArch يبدأ الآن. ستفتحه هذه الصفحة حين يصبح جاهزاً."],
  failed: ["ZenArch did not answer. Try again, or type zenarch in a terminal.", "لم يُجب ZenArch. حاول من جديد، أو اكتب zenarch في الطرفية."],
  refused: ["This was refused. Type zenarch in a terminal: it opens this page signed in.", "رُفض الطلب. اكتب zenarch في الطرفية: يفتح هذه الصفحة وأنت داخل."],
};
let said;

// The cockpit keeps the human's language and theme in this browser.
let prefs = {};
try {
  prefs = JSON.parse(localStorage.getItem("zenarch.prefs.v1") ?? "{}") ?? {};
} catch {
  // No choice was saved.
}
if (prefs.theme === "light" || prefs.theme === "dark") root.dataset.theme = prefs.theme;
setLang(prefs.lang ?? (navigator.language.startsWith("ar") ? "ar" : "en"));

function setLang(lang) {
  const ar = lang === "ar";
  root.lang = root.dataset.lang = ar ? "ar" : "en";
  root.dir = ar ? "rtl" : "ltr";
  say(said);
}
function say(key) {
  said = key;
  state.textContent = key === undefined ? "" : WORDS[key][root.lang === "ar" ? 1 : 0];
}

// The newest line of the log is the last one.
const log = document.querySelector("pre");
if (log !== null) log.scrollTop = log.scrollHeight;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Wait for the cockpit, or for a new safe page when the start failed again. */
async function waitForStart() {
  for (let i = 0; i < 120; i++) {
    await sleep(1000);
    try {
      const res = await fetch("/api/sitrep", { credentials: "same-origin", cache: "no-store" });
      const again = res.status === 503 && (await res.json()).since !== document.body.dataset.since;
      if (res.ok || again) return location.reload();
    } catch {
      // Nobody answers yet.
    }
  }
  say("failed");
  for (const b of buttons) b.disabled = false;
}

async function start(action) {
  for (const b of buttons) b.disabled = true;
  say("starting");
  try {
    const res = await fetch("/api/safe-mode", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, confirm: true }) });
    if (res.ok) return void waitForStart();
    say("refused");
  } catch {
    say("failed");
  }
  for (const b of buttons) b.disabled = false;
}

for (const b of buttons) b.addEventListener("click", () => void start(b.dataset.action));
document.getElementById("lang").addEventListener("click", () => setLang(root.lang === "ar" ? "en" : "ar"));
