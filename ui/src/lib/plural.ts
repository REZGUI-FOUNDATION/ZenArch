// Counted words in English and Arabic (P6-163): "1 session", "4 sessions", «جلسة واحدة», «جلستان», «4 جلسات», «11 جلسة».
// A word in i18n writes "{n|session}": translate() puts the number and the right form of the noun. Pure.
// Arabic has six plural categories (Intl.PluralRules "ar": zero, one, two, few, many, other); "zero" reads as "other".
import type { Lang } from "./i18n.ts";

interface ArForms { one: string; two: string; few: string; many: string; other: string }
interface Noun { en: readonly [one: string, other: string]; ar: ArForms }

const ar = (one: string, two: string, few: string, many: string, other: string): ArForms => ({ one, two, few, many, other });

/** Each form holds "{n}" where the number goes; Arabic one and two carry no number (واحدة, ـان). */
export const NOUNS = {
  session: { en: ["{n} session", "{n} sessions"], ar: ar("جلسة واحدة", "جلستان", "{n} جلسات", "{n} جلسة", "{n} جلسة") },
  agent: { en: ["{n} agent", "{n} agents"], ar: ar("وكيل واحد", "وكيلان", "{n} وكلاء", "{n} وكيلًا", "{n} وكيل") },
  prompt: { en: ["{n} prompt", "{n} prompts"], ar: ar("طلب واحد", "طلبان", "{n} طلبات", "{n} طلبًا", "{n} طلب") },
  toolCall: { en: ["{n} tool call", "{n} tool calls"], ar: ar("استدعاء أداة واحد", "استدعاءان للأدوات", "{n} استدعاءات للأدوات", "{n} استدعاءً للأدوات", "{n} استدعاء للأدوات") },
  file: { en: ["{n} file", "{n} files"], ar: ar("ملف واحد", "ملفان", "{n} ملفات", "{n} ملفًا", "{n} ملف") },
  step: { en: ["{n} step", "{n} steps"], ar: ar("خطوة واحدة", "خطوتان", "{n} خطوات", "{n} خطوة", "{n} خطوة") },
  day: { en: ["{n} day", "{n} days"], ar: ar("يوم واحد", "يومان", "{n} أيام", "{n} يومًا", "{n} يوم") },
  hour: { en: ["{n} h", "{n} h"], ar: ar("ساعة واحدة", "ساعتان", "{n} ساعات", "{n} ساعة", "{n} ساعة") },
  minute: { en: ["{n} min", "{n} min"], ar: ar("دقيقة واحدة", "دقيقتان", "{n} دقائق", "{n} دقيقة", "{n} دقيقة") },
  time: { en: ["{n} time", "{n} times"], ar: ar("مرة واحدة", "مرتان", "{n} مرات", "{n} مرة", "{n} مرة") },
  model: { en: ["{n} model", "{n} models"], ar: ar("نموذج واحد", "نموذجان", "{n} نماذج", "{n} نموذجًا", "{n} نموذج") },
  case: { en: ["{n} case", "{n} cases"], ar: ar("حالة واحدة", "حالتان", "{n} حالات", "{n} حالة", "{n} حالة") },
  company: { en: ["{n} company", "{n} companies"], ar: ar("شركة واحدة", "شركتان", "{n} شركات", "{n} شركة", "{n} شركة") },
  alert: { en: ["{n} alert", "{n} alerts"], ar: ar("تنبيه واحد", "تنبيهان", "{n} تنبيهات", "{n} تنبيهًا", "{n} تنبيه") },
  task: { en: ["{n} task", "{n} tasks"], ar: ar("مهمة واحدة", "مهمتان", "{n} مهام", "{n} مهمة", "{n} مهمة") },
  entry: { en: ["{n} entry", "{n} entries"], ar: ar("قيد واحد", "قيدان", "{n} قيود", "{n} قيدًا", "{n} قيد") },
} as const satisfies Record<string, Noun>;

export type NounName = keyof typeof NOUNS;

const RULES: Record<Lang, Intl.PluralRules> = { en: new Intl.PluralRules("en"), ar: new Intl.PluralRules("ar") };

/** The number inside a value that may already be formatted ("1,234", "1 234"); NaN when it is not a number. */
function numberOf(value: string | number): number {
  return typeof value === "number" ? value : Number(value.replace(/[\s,٬  ]/g, ""));
}

/** "{n} {noun}" in the right form; `value` is shown as given, so a formatted number keeps its separators. */
export function counted(lang: Lang, value: string | number, noun: NounName): string {
  const n = numberOf(value);
  if (!Number.isFinite(n)) return String(value);
  const forms: Noun = NOUNS[noun];
  if (lang === "en") return forms.en[RULES.en.select(n) === "one" ? 0 : 1].replace("{n}", String(value));
  const cat = RULES.ar.select(n);
  const form = cat === "zero" ? forms.ar.other : forms.ar[cat as keyof ArForms];
  return form.replace("{n}", String(value));
}

export function isNoun(name: string): name is NounName {
  return Object.hasOwn(NOUNS, name);
}

/** A list of names: «، » in Arabic, ", " in English. */
export function listOf(lang: Lang, items: readonly string[]): string {
  return items.join(lang === "ar" ? "، " : ", ");
}
