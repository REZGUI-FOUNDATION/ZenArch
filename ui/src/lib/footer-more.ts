// The row under the message box (P6-136): a new person sees only the model choice. Project, mode, branch and usage fold behind
// one "more" control, and once opened it stays open. Kept in this browser, like the other small choices. Pure parse.
export const MORE_KEY = "zenarch.footer.more.v1";
export const parseMore = (text: string | null): boolean => text === "1";
export const readMore = (): boolean => { try { return parseMore(localStorage.getItem(MORE_KEY)); } catch { return false; } };
export const saveMore = (open: boolean): void => { try { localStorage.setItem(MORE_KEY, open ? "1" : "0"); } catch { /* a private window: it stays open for this visit only */ } };
