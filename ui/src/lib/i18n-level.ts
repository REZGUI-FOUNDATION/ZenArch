// Words of the adapter level (P6-154), English and Arabic. Split from i18n.ts to keep files small.
export const levelEn = {
  "alevel.label": "Level: {level}",
  "alevel.experimental": "experimental",
  "alevel.compatible": "compatible",
  "alevel.verified": "verified",
  "alevel.deprecated": "deprecated",
  "alevel.none": "Level: not stated",
  "alevel.title": "Adapter levels",
  "alevel.hint": "The level comes from the adapter kit that runs the adapter on recorded replies. Verified also needs a dated live check.",
  "alevel.live": "Live check: {date}",
} as const;

export const levelAr: Record<keyof typeof levelEn, string> = {
  "alevel.label": "المستوى: {level}",
  "alevel.experimental": "تجريبي",
  "alevel.compatible": "متوافق",
  "alevel.verified": "مُتحقَّق منه",
  "alevel.deprecated": "متروك",
  "alevel.none": "المستوى: غير مذكور",
  "alevel.title": "مستويات المحوّلات",
  "alevel.hint": "المستوى يأتي من عدّة المحوّلات التي تشغّل المحوّل على ردود مسجّلة. والمتحقَّق منه يحتاج أيضاً إلى فحص حي مؤرَّخ.",
  "alevel.live": "الفحص الحي: {date}",
};
