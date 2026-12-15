// Types for injection.mjs (plain JavaScript with no dependencies).
export type InjectionKind = "hidden-tags" | "bidi" | "zero-width" | "override" | "role";
/** The kinds of injection marks found in text (sorted, unique). */
export function scanInjection(text: string): InjectionKind[];
/** The text with one warning line first when marks were found; the text itself is unchanged. */
export function markText(text: string): { text: string; kinds: InjectionKind[] };
