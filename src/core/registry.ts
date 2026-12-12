// The plugin registry: register, enable, disable and unregister plugins.
// A plugin never touches the core directly. It gets a context whose every registration
// (event handlers, services, cleanup functions) is recorded; disabling the plugin undoes
// all of them in reverse order, so the system returns exactly to its prior state.

import type { Disposer, EventBus, EventDef, Guard, Listener, Modifier } from "./events.ts";
import { type Manifest, parseManifest } from "./manifest.ts";

/** What a plugin can do while it is enabled. */
export interface PluginContext {
  readonly manifest: Manifest;
  readonly options: Readonly<Record<string, unknown>>;
  on<T>(event: EventDef<T>, listener: Listener<T>): Disposer;
  modify<T>(event: EventDef<T>, modifier: Modifier<T>): Disposer;
  guard<T, R>(event: EventDef<T>, guard: Guard<T, R>): Disposer;
  emit<T>(event: EventDef<T>, payload: T): Promise<void>;
  /** Offer a service listed in manifest.provides. */
  provide<S>(service: string, value: S): Disposer;
  /** Get a service listed in manifest.requires. */
  inject<S>(service: string): S;
  /** Run fn when the plugin is disabled (timers, open files, watchers). */
  onDispose(fn: () => void | Promise<void>): void;
}

/** A plugin: its manifest and the function that wires it in. */
export interface Plugin {
  manifest: unknown;
  activate(ctx: PluginContext): void | Promise<void>;
}

export type PluginState = "disabled" | "enabled";

/** Thrown for a registry rule broken by the caller (unknown plugin, missing service, dependents). */
export class PluginError extends Error {
  override name = "PluginError";
}

interface Entry {
  manifest: Manifest;
  plugin: Plugin;
  state: PluginState;
  cleanup: (() => void | Promise<void>)[];
}

export class Registry {
  readonly #bus: EventBus;
  readonly #entries = new Map<string, Entry>();
  readonly #services = new Map<string, { owner: string; value: unknown }>();

  constructor(bus: EventBus) {
    this.#bus = bus;
  }

  /** Check the manifest and add the plugin, disabled. */
  register(plugin: Plugin): Manifest {
    const manifest = parseManifest(plugin.manifest);
    if (this.#entries.has(manifest.name)) throw new PluginError(`plugin "${manifest.name}" is already registered`);
    if (typeof plugin.activate !== "function") throw new PluginError(`plugin "${manifest.name}" has no activate()`);
    this.#entries.set(manifest.name, { manifest, plugin, state: "disabled", cleanup: [] });
    return manifest;
  }

  /** Activate a plugin. If activate() fails, everything it registered is undone and the error is thrown. */
  async enable(name: string, options: Record<string, unknown> = {}): Promise<void> {
    const entry = this.#get(name);
    if (entry.state === "enabled") return;
    const missing = entry.manifest.requires.filter((service) => !this.#services.has(service));
    if (missing.length > 0) throw new PluginError(`plugin "${name}" needs missing services: ${missing.join(", ")}`);
    const taken = entry.manifest.provides.filter((service) => this.#services.has(service));
    if (taken.length > 0) throw new PluginError(`plugin "${name}" provides services already offered: ${taken.join(", ")}`);

    entry.state = "enabled";
    try {
      await entry.plugin.activate(this.#context(entry, options));
    } catch (error) {
      await this.#undo(entry);
      throw error;
    }
  }

  /** Undo every registration of the plugin. Refused while an enabled plugin uses one of its services. */
  async disable(name: string): Promise<void> {
    const entry = this.#get(name);
    if (entry.state === "disabled") return;
    const users = this.#dependents(entry);
    if (users.length > 0) throw new PluginError(`plugin "${name}" is still needed by: ${users.join(", ")}`);
    await this.#undo(entry);
  }

  /** Disable the plugin if needed, then forget it. */
  async unregister(name: string): Promise<void> {
    await this.disable(name);
    this.#entries.delete(name);
  }

  state(name: string): PluginState | undefined {
    return this.#entries.get(name)?.state;
  }

  /** Plugins with their state, and services with their owner, sorted. Used by tests and settings. */
  snapshot(): { plugins: Record<string, PluginState>; services: Record<string, string> } {
    const plugins: Record<string, PluginState> = {};
    for (const name of [...this.#entries.keys()].sort()) plugins[name] = this.#get(name).state;
    const services: Record<string, string> = {};
    for (const name of [...this.#services.keys()].sort()) services[name] = this.#services.get(name)?.owner ?? "";
    return { plugins, services };
  }

  #get(name: string): Entry {
    const entry = this.#entries.get(name);
    if (!entry) throw new PluginError(`plugin "${name}" is not registered`);
    return entry;
  }

  #dependents(entry: Entry): string[] {
    const offered = new Set(
      [...this.#services].filter(([, service]) => service.owner === entry.manifest.name).map(([key]) => key),
    );
    return [...this.#entries.values()]
      .filter((other) => other !== entry && other.state === "enabled")
      .filter((other) => other.manifest.requires.some((service) => offered.has(service)))
      .map((other) => other.manifest.name)
      .sort();
  }

  // Run the cleanup list in reverse order. Every step runs even if one fails; the first error is thrown after.
  async #undo(entry: Entry): Promise<void> {
    const steps = entry.cleanup.splice(0).reverse();
    entry.state = "disabled";
    const errors: unknown[] = [];
    for (const step of steps) {
      try {
        await step();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) throw new AggregateError(errors, `cleanup of "${entry.manifest.name}" failed`);
  }

  #context(entry: Entry, options: Record<string, unknown>): PluginContext {
    const { manifest } = entry;
    const live = () => {
      if (entry.state !== "enabled") throw new PluginError(`plugin "${manifest.name}" is disabled`);
    };
    const track = (dispose: Disposer): Disposer => {
      entry.cleanup.push(dispose);
      return dispose;
    };
    return {
      manifest,
      options: Object.freeze({ ...options }),
      on: (event, listener) => (live(), track(this.#bus.on(event, listener))),
      modify: (event, modifier) => (live(), track(this.#bus.modify(event, modifier))),
      guard: (event, guard) => (live(), track(this.#bus.guard(event, guard))),
      emit: (event, payload) => (live(), this.#bus.emit(event, payload)),
      provide: <S>(service: string, value: S): Disposer => {
        live();
        if (!manifest.provides.includes(service)) {
          throw new PluginError(`plugin "${manifest.name}" did not declare service "${service}" in provides`);
        }
        if (this.#services.has(service)) throw new PluginError(`service "${service}" is already offered`);
        const record = { owner: manifest.name, value };
        this.#services.set(service, record);
        return track(() => {
          if (this.#services.get(service) === record) this.#services.delete(service);
        });
      },
      inject: <S>(service: string): S => {
        live();
        if (!manifest.requires.includes(service)) {
          throw new PluginError(`plugin "${manifest.name}" did not declare service "${service}" in requires`);
        }
        const found = this.#services.get(service);
        if (!found) throw new PluginError(`service "${service}" is not available`);
        return found.value as S;
      },
      onDispose: (fn) => {
        live();
        entry.cleanup.push(fn);
      },
    };
  }
}
