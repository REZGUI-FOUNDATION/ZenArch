// The assistant skill (P6-130, design docs/design/P6-125-connect-first.md section 4): a short core and one topic
// per question tell any model what ZenArch is. The files are in assets/assistant/ (next to src/ and dist/).
// Pure apart from reading those files once. A missing or unreadable file never breaks the chat: the prompt
// then falls back to the language line alone.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Board, 14/12/2026: answer in the language the human writes in, as Claude does. Sent first, never stored. */
export const REPLY_LANGUAGE = "Reply in the same language as the user's latest message (for example Arabic to Arabic, English to English).";

export const TOPIC_IDS = ["connect", "sessions", "decisions", "tasks", "modes", "repair", "phone", "privacy", "tools"] as const;
export type TopicId = (typeof TOPIC_IDS)[number];

export interface Skill {
  core: string;
  topics: Record<TopicId, string>;
}

/** What the model may be told about the state: a name, a model id, and counts only. */
export interface Facts {
  version: string;
  gateway?: string | undefined;
  model: string;
  sessionsWorking: number;
  waiting: number;
  stuck: number;
  openTasks: number;
}

const MAX_TOPICS = 2;

/** The folder of the skill files, from src/core/ or dist/core/ (two levels up is the package root). */
export const skillDir = (): string => path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "assistant");

/** The words of the question that choose a topic, in English, Arabic and French. A short Latin word matches at the start of a word. */
const KEYWORDS: Record<TopicId, string[]> = {
  connect: ["connect", "connexion", "connecter", "gateway", "passerelle", "ollama", "lm studio", "endpoint", "local model", "modele local", "claude code", "hook", "setup", "ربط", "اربط", "اتصال", "اتصل", "بوابه", "نموذج محلي", "النموذج المحلي"],
  sessions: ["session", "agent", "stuck", "working", "idle", "bloque", "en cours", "جلسه", "جلسات", "وكيل", "الوكلاء", "متعثر", "عالق", "يعمل"],
  decisions: ["decision", "approve", "approval", "allow", "deny", "autoris", "refus", "card", "needs you", "demande", "قرار", "قرارات", "اسمح", "ارفض", "موافقه", "اذن", "يحتاجك", "بطاقه"],
  tasks: ["task", "tache", "kanban", "recurring", "todo", "to-do", "calendar", "calendrier", "recurrent", "مهمه", "مهام", "تقويم", "متكرر"],
  modes: ["godmode", "god mode", "mode", "bypass", "autonom", "trusted", "trust", "permission", "صلاحيات", "صلاحيه", "الوضع المطلق", "وضع", "استقلاليه", "موثوق"],
  repair: ["repair", "fix", "health", "broken", "crash", "self-repair", "repar", "sante", "panne", "casse", "اصلاح", "اصلح", "صحه", "عطل", "معطل", "تصليح"],
  phone: ["phone", "mobile", "pair", "telephone", "portable", "jumel", "appair", "هاتف", "الهاتف", "جوال", "موبايل", "اقتران", "اقرن"],
  tools: ["tool", "installed", "paperclip", "openclaw", "network map", "discover", "outil", "installe", "carte", "اداه", "ادوات", "مثبت", "خريطه", "الشبكه", "اكتشف"],
  privacy: ["privacy", "private", "data", "secret", "telemetry", "analytics", "leave", "confidential", "vie privee", "donnees", "cle", "key", "token", "خصوصيه", "بيانات", "سر", "اسرار", "مفتاح", "تتبع"],
};

/** Lower case, no accents, Arabic without marks and with one form of alef, so a keyword matches however it was typed. */
export function plain(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f\u064b-\u065f\u0640]/g, "").replace(/[\u0623\u0625\u0622]/g, "\u0627").replace(/\u0649/g, "\u064a").replace(/\u0629/g, "\u0647");
}

const patterns: Record<TopicId, RegExp[]> = Object.fromEntries(
  TOPIC_IDS.map((id) => [id, KEYWORDS[id].map((k) => {
    const word = plain(k).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Latin keywords start at a word; Arabic ones may follow a prefix letter (the definite article, "and", "by").
    return /^[a-z0-9 -]+$/.test(plain(k)) ? new RegExp(`(?<![a-z0-9])${word}`) : new RegExp(word);
  })]),
) as Record<TopicId, RegExp[]>;

/** At most two topics for this question, the most keywords first (ties in the fixed order above). Pure. */
export function pickTopics(text: string): TopicId[] {
  const t = plain(text);
  return TOPIC_IDS.map((id, order) => ({ id, order, score: patterns[id].filter((p) => p.test(t)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, MAX_TOPICS)
    .map((x) => x.id);
}

const body = (file: string): string => readFileSync(file, "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/^---\n[\s\S]*?\n---\n/, "").trim();

/** Read the core and the topics from `dir`; undefined when the core is missing. A missing topic is empty. */
export function loadSkill(dir: string = skillDir()): Skill | undefined {
  try {
    const core = body(path.join(dir, "SKILL.md"));
    if (core === "") return undefined;
    const topics = {} as Record<TopicId, string>;
    for (const id of TOPIC_IDS) {
      try {
        topics[id] = body(path.join(dir, "topics", `${id}.md`));
      } catch {
        topics[id] = "";
      }
    }
    return { core, topics };
  } catch { // silent: no skill files means the chat falls back to the language line (design P6-125, part 4)
    return undefined;
  }
}

let loaded: Skill | undefined;

/** The skill of this install, read once. A failed read is tried again at the next call. */
export function theSkill(): Skill | undefined {
  loaded ??= loadSkill();
  return loaded;
}

const clean = (s: string, max: number): string => s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);

/** A few lines of numbers and names, made by code. No path, no session or project name, no message text. Pure. */
export function factsText(f: Facts): string {
  const count = (n: number): number => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  return [
    "Facts about this ZenArch right now (counts only):",
    `- ZenArch version: ${clean(f.version, 20)}`,
    ...(f.gateway === undefined || f.gateway === "" ? [] : [`- Gateway: ${clean(f.gateway, 60)}`]),
    `- Model: ${clean(f.model, 200)}`,
    `- Sessions working: ${count(f.sessionsWorking)}; waiting for the human: ${count(f.waiting)}; stuck: ${count(f.stuck)}`,
    `- Open tasks: ${count(f.openTasks)}`,
  ].join("\n");
}

/** The system prompt: core, language line, facts, then the topics of the question. With no skill files, the language line alone. */
export function systemPrompt(input: { text: string; facts?: Facts | undefined; skill?: Skill | undefined }): string {
  const skill = "skill" in input ? input.skill : theSkill();
  if (skill === undefined) return REPLY_LANGUAGE;
  const topics = pickTopics(input.text).map((id) => skill.topics[id]).filter((t) => t !== "");
  return [skill.core, REPLY_LANGUAGE, ...(input.facts === undefined ? [] : [factsText(input.facts)]), ...topics].join("\n\n");
}
