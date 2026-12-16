// Words of the phone layout (P6-005), English and Arabic.
export const placesEn = {
  "tab.inbox": "Inbox",
  "tab.more": "More",
  "places.back": "Back to More",
  "places.unread": "{n} unread",
  "places.sections": "More sections",
  "places.noChat": "Chats are started and answered on the PC.",
} as const;

export const placesAr: Record<keyof typeof placesEn, string> = {
  "tab.inbox": "الوارد",
  "tab.more": "المزيد",
  "places.back": "العودة إلى المزيد",
  "places.unread": "{n} غير مقروء",
  "places.sections": "أقسام أخرى",
  "places.noChat": "تبدأ المحادثات ويُجاب عنها على الحاسوب.",
};
