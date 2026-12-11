// The event bus: typed events checked with zod, in three dispatch modes.
// - emit:      every listener sees the payload; a failing listener is reported and the others still run.
// - waterfall: a modify chain; each handler gets the value and returns the next one.
// - bail:      handlers run in order until one returns a result (used by policies to stop an action).
// Every registration returns a Disposer, so a plugin's handlers can be removed exactly.

import type { z } from "zod";

/** Removes what one registration added. Safe to call more than once. */
export type Disposer = () => void;

/** A named event with the zod schema its payload must match. */
export interface EventDef<T> {
  readonly name: string;
  readonly schema: z.ZodType<T>;
}

/** Declare an event once and share the object; the bus checks payloads against its schema. */
export function defineEvent<T>(name: string, schema: z.ZodType<T>): EventDef<T> {
  if (!/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/.test(name)) {
    throw new Error(`event name must look like "area.action", got "${name}"`);
  }
  return Object.freeze({ name, schema });
}

export type Listener<T> = (payload: T) => void | Promise<void>;
export type Modifier<T> = (value: T) => T | Promise<T>;
export type Guard<T, R> = (payload: T) => R | undefined | Promise<R | undefined>;

/** Called when an emit listener throws. The default writes to stderr. */
export type ErrorReporter = (error: unknown, event: string) => void;

type Mode = "emit" | "waterfall" | "bail";
type AnyHandler = (value: never) => unknown;

export class EventBus {
  readonly #handlers = new Map<string, AnyHandler[]>();
  readonly #report: ErrorReporter;

  constructor(report: ErrorReporter = defaultReporter) {
    this.#report = report;
  }

  /** Listen to emit(). */
  on<T>(event: EventDef<T>, listener: Listener<T>): Disposer {
    return this.#add("emit", event, listener);
  }

  /** Join the modify chain of waterfall(). Handlers run in registration order. */
  modify<T>(event: EventDef<T>, modifier: Modifier<T>): Disposer {
    return this.#add("waterfall", event, modifier);
  }

  /** Join bail(). Return undefined to let the next guard decide, or a result to stop there. */
  guard<T, R>(event: EventDef<T>, guard: Guard<T, R>): Disposer {
    return this.#add("bail", event, guard);
  }

  /** Check the payload, then call every listener. A failing listener does not stop the others. */
  async emit<T>(event: EventDef<T>, payload: T): Promise<void> {
    const value = event.schema.parse(payload);
    for (const listener of this.#list("emit", event)) {
      try {
        await (listener as Listener<T>)(value);
      } catch (error) {
        this.#report(error, event.name);
      }
    }
  }

  /** Pass the value through every modifier; the value is checked before and after each step. */
  async waterfall<T>(event: EventDef<T>, initial: T): Promise<T> {
    let value = event.schema.parse(initial);
    for (const modifier of this.#list("waterfall", event)) {
      value = event.schema.parse(await (modifier as Modifier<T>)(value));
    }
    return value;
  }

  /** Ask the guards in order; the first result that is not undefined wins. A throwing guard throws here. */
  async bail<T, R>(event: EventDef<T>, payload: T): Promise<R | undefined> {
    const value = event.schema.parse(payload);
    for (const guard of this.#list("bail", event)) {
      const result = await (guard as Guard<T, R>)(value);
      if (result !== undefined) return result;
    }
    return undefined;
  }

  /** Number of handlers, for one event or for all; "mode:event" keys, sorted. Used by tests and settings. */
  snapshot(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const key of [...this.#handlers.keys()].sort()) out[key] = this.#handlers.get(key)?.length ?? 0;
    return out;
  }

  #add(mode: Mode, event: EventDef<unknown>, handler: AnyHandler): Disposer {
    const key = `${mode}:${event.name}`;
    const list = this.#handlers.get(key) ?? [];
    list.push(handler);
    this.#handlers.set(key, list);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const current = this.#handlers.get(key);
      if (!current) return;
      const index = current.indexOf(handler);
      if (index >= 0) current.splice(index, 1);
      if (current.length === 0) this.#handlers.delete(key);
    };
  }

  // A copy, so a handler that registers or disposes during dispatch does not change the running loop.
  #list(mode: Mode, event: EventDef<unknown>): AnyHandler[] {
    return [...(this.#handlers.get(`${mode}:${event.name}`) ?? [])];
  }
}

function defaultReporter(error: unknown, event: string): void {
  console.error(`[zenarch] listener of "${event}" failed:`, error);
}
