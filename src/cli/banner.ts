// The ZenArch mark in the terminal (P1-063), the same screen as the installers (P1-062).
// Shown only when `zenarch` starts from a terminal; the icon and autostart run with --no-wait and no window.
// Pure: the colour depth, the glyph set and the version are parameters.

/** Colour depth as Node's tty getColorDepth() reports it: 1 (none), 4, 8 or 24 bits. */
export type Depth = 1 | 4 | 8 | 24;
export type Role = "torii" | "ink" | "dim";

const RGB: Record<Role, string> = { torii: "255;107;74", ink: "246;244;239", dim: "138;143;152" };
const C256: Record<Role, number> = { torii: 209, ink: 255, dim: 245 };
const C16: Record<Role, number> = { torii: 91, ink: 97, dim: 90 };

export function paint(text: string, role: Role, depth: Depth): string {
  if (depth === 1) return text;
  const code = depth === 24 ? `38;2;${RGB[role]}` : depth === 8 ? `38;5;${C256[role]}` : String(C16[role]);
  return `\x1b[${code}m${text}\x1b[0m`;
}

export interface Glyphs {
  lo: string;
  hi: string;
  dot: string;
  tick: string;
}

/** Windows Terminal and other terminals get the check mark; the old Windows console font has only √. */
export function glyphs(platform: NodeJS.Platform, env: Record<string, string | undefined>): Glyphs {
  const tick = platform === "win32" && !env["WT_SESSION"] ? "√" : "✓";
  return { lo: "▄", hi: "▀", dot: "●", tick };
}

/** The mark (arc over three dots) with the name, version and tagline beside it. */
export function banner(version: string, depth: Depth, g: Glyphs): string {
  const p = (t: string, r: Role): string => paint(t, r, depth);
  return [
    "",
    `      ${p(g.lo.repeat(5), "torii")}`,
    `    ${p(g.lo + g.hi, "torii")}     ${p(g.hi + g.lo, "torii")}    ${p("ZenArch", "ink")} ${p(version, "dim")}`,
    `    ${p(`${g.dot}   ${g.dot}   ${g.dot}`, "ink")}    ${p("the human gateway to everything", "dim")}`,
    "",
  ].join("\n");
}

/** One step line with a tick, as in the installers. */
export function tickLine(text: string, depth: Depth, g: Glyphs): string {
  return `  ${paint(g.tick, "torii", depth)} ${paint(text, "ink", depth)}`;
}
