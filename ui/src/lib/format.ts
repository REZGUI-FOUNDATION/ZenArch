// Numbers, times and durations for the screen. Pure; the language comes in as an argument.
import { localeOf, translate } from "./i18n.ts";
import type { Key, Lang } from "./i18n.ts";

type Tr = (key: Key, vars?: Record<string, string | number>) => string;

/** A long span in one plain unit: "40 min", "25 h", "2 days" (Arabic «40 دقيقة», «25 ساعة», «يومان»). */
export function span(minutes: number, t: Tr): string {
  const m = Math.max(0, Math.floor(minutes));
  if (m < 60) return t("time.spanMin", { n: m });
  if (m < 48 * 60) return t("time.spanHours", { n: Math.floor(m / 60) });
  return t("time.days", { n: Math.floor(m / 1440) });
}

export function duration(ms: number, lang: Lang): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return translate(lang, "time.underMinute");
  if (minutes < 60) return translate(lang, "time.minutes", { n: minutes });
  if (minutes < 48 * 60) return translate(lang, "time.hours", { h: Math.floor(minutes / 60), m: String(minutes % 60).padStart(2, "0") });
  return translate(lang, "time.days", { n: Math.floor(minutes / 1440) });
}

/** Clock time (24 h) of an ISO date, or the date and time when it is not today. */
export function clock(iso: string, lang: Lang, now: number = Date.now()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const sameDay = new Date(now).toDateString() === date.toDateString();
  const options: Intl.DateTimeFormatOptions = sameDay
    ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }
    : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
  return new Intl.DateTimeFormat(localeOf(lang), options).format(date);
}

export function count(n: number, lang: Lang): string {
  return new Intl.NumberFormat(localeOf(lang)).format(n);
}

/** A percentage as the server gave it, rounded to a whole number (never above what was recorded). */
export function percent(n: number, lang: Lang): string {
  return new Intl.NumberFormat(localeOf(lang), { style: "percent", maximumFractionDigits: 0 }).format(Math.floor(n) / 100);
}
