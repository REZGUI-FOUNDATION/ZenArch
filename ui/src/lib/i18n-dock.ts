// Words of the chat in three sizes (P6-135), in English and Arabic; split from i18n.ts to keep files small.

export const dockEn = {
  "dock.title": "Chat",
  "dock.open": "Open the chat",
  "dock.openN": "Open the chat, {n} new",
  "dock.minimize": "Minimize the chat",
  "dock.expand": "Chat on the full page",
  "dock.shrink": "Chat at the side",
  "dock.ready": "Ready",
  "dock.start": "Ready to start a chat",
  "dock.off": "Not connected",
  "dock.blank": "Your conversation shows here.",
  "dock.unread": "New replies: {n}",
  "keys.chat": "Open or fold the chat",
  "keys.chatFull": "Leave the full-page chat (back to the side)",
} as const;

export const dockAr: Record<keyof typeof dockEn, string> = {
  "dock.title": "الشات",
  "dock.open": "افتح الشات",
  "dock.openN": "افتح الشات، {n} جديد",
  "dock.minimize": "صغّر الشات",
  "dock.expand": "الشات على الصفحة كاملة",
  "dock.shrink": "الشات بجانب الصفحة",
  "dock.ready": "جاهز",
  "dock.start": "جاهز لبدء محادثة",
  "dock.off": "غير متصل",
  "dock.blank": "تظهر محادثتك هنا.",
  "dock.unread": "ردود جديدة: {n}",
  "keys.chat": "افتح الشات أو اطوِه",
  "keys.chatFull": "اترك الشات الكامل (يعود إلى الجانب)",
};
