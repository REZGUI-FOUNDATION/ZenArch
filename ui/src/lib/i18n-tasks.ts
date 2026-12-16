// Words of the add-a-task form (P6-083), English and Arabic.
export const tasksEn = {
  "tasks.add": "Add a task",
  "tasks.add.title": "Title",
  "tasks.add.goal": "Goal (optional)",
  "tasks.add.save": "Add to Inbox",
  "tasks.add.cancel": "Cancel",
  "tasks.add.failed": "Not added: {why}",
} as const;

export const tasksAr: Record<keyof typeof tasksEn, string> = {
  "tasks.add": "إضافة مهمة",
  "tasks.add.title": "العنوان",
  "tasks.add.goal": "الهدف (اختياري)",
  "tasks.add.save": "أضف إلى الوارد",
  "tasks.add.cancel": "إلغاء",
  "tasks.add.failed": "لم تُضَف: {why}",
};
