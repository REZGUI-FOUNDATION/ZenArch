// Words of the Settings sub-tabs (English and Arabic).

export const settingsTabsEn = {
  "settings.tabs.label": "Settings topics",
  "settings.tab.general": "General",
  "settings.tab.assistant": "Assistant and models",
  "settings.tab.agents": "Agents and Claude Code",
  "settings.tab.policy": "Policy and safety",
  "settings.tab.notify": "Notifications and phone",
  "settings.tab.system": "Data and system",
} as const;

export const settingsTabsAr: Record<keyof typeof settingsTabsEn, string> = {
  "settings.tabs.label": "مواضيع الإعدادات",
  "settings.tab.general": "عام",
  "settings.tab.assistant": "المساعد والنماذج",
  "settings.tab.agents": "الوكلاء و Claude Code",
  "settings.tab.policy": "السياسة والأمان",
  "settings.tab.notify": "التنبيهات والهاتف",
  "settings.tab.system": "البيانات والنظام",
};
