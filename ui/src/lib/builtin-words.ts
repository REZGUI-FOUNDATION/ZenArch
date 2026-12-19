// Names the server sends in English for what ships with ZenArch (plan recipes, install-helper steps), shown in the
// page language by their id. Anything else (a recipe the person made, a plugin's step) is shown as it came. Pure.
import type { Key, T } from "./i18n.ts";
import { planEn } from "./i18n-plan.ts";
import { wizardEn } from "./i18n-wizard.ts";

const known = (key: string, words: object): key is Key => Object.hasOwn(words, key);

function byId(key: string, words: object, fallback: string, t: T): string {
  return known(key, words) ? t(key) : fallback;
}

/** A plan recipe chip: the three built in recipes have their own words; a person's recipe keeps its name. */
export const recipeName = (r: { id: string; name: string; builtin?: boolean }, t: T): string =>
  r.builtin === true ? byId(`plan.recipe.name.${r.id}`, planEn, r.name, t) : r.name;

/** The title of a shipped install-helper recipe, by its tool. */
export const wizardName = (r: { tool: string; name: string }, t: T): string => byId(`wiz.recipe.${r.tool}`, wizardEn, r.name, t);

/** The title of a shipped install-helper step, by its id. */
export const wizardStep = (s: { id: string; title: string }, t: T): string => byId(`wiz.step.${s.id}`, wizardEn, s.title, t);
