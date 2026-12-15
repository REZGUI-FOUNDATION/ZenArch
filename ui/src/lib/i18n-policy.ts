// Words of the policy lists in Settings (P2-114), English and Arabic.
export const policyEn = {
  "policy.denyTitle": "Never allow",
  "policy.denyHint": "Your personal deny list: a command that contains this text is refused in every mode, godmode included.",
  "policy.approvalsTitle": "Always allowed",
  "policy.approvalsHint": "Commands you allowed with \"Always allow here\" on a decision card. Each one holds for the same command in the same project only, and never for a hard-to-undo action.",
  "policy.empty": "Nothing here.",
  "policy.anyTool": "any tool",
  "policy.inProject": "in {project}",
  "policy.remove": "Remove",
  "policy.removeLabel": "Remove: {text}",
  "policy.offline": "Could not reach ZenArch.",
  "policy.failed": "Not saved: {why}",
  "policy.addText": "Text to refuse",
  "policy.add": "Add",
} as const;

export const policyAr: Record<keyof typeof policyEn, string> = {
  "policy.denyTitle": "لا يُسمح أبدًا",
  "policy.denyHint": "قائمة المنع الخاصة بك: يُرفض كل أمر يحتوي هذا النص في كل الأوضاع، بما فيها الوضع المطلق.",
  "policy.approvalsTitle": "مسموح دائمًا",
  "policy.approvalsHint": "أوامر سمحت بها عبر \"اسمح دائمًا هنا\" في بطاقة القرار. كل واحد منها يسري على الأمر نفسه في المشروع نفسه فقط، ولا يسري أبدًا على فعل صعب التراجع عنه.",
  "policy.empty": "لا شيء هنا.",
  "policy.anyTool": "أي أداة",
  "policy.inProject": "في {project}",
  "policy.remove": "إزالة",
  "policy.removeLabel": "إزالة: {text}",
  "policy.offline": "تعذّر الوصول إلى ZenArch.",
  "policy.failed": "لم يُحفظ: {why}",
  "policy.addText": "النص المرفوض",
  "policy.add": "إضافة",
};
