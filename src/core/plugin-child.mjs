// The child side of an isolated plugin (task P4-011, design docs/design/P4-001-plugin-isolation.md).
// The host forks this file under Node's permission model. It loads one plugin and gives it a small
// PluginContext whose calls become messages on the IPC channel; the host owns the event bus (rule 14).
// Zero dependencies: it imports nothing from the core, so the child needs read access to little.
// Messages, host to child: activate { entry, manifest, options }, event { name, payload }, dispose.
// Messages, child to host: ready, on { name }, off { name }, emit { name, payload }, error { message, code? }, disposed.
// modify, guard, provide and inject are not available to an isolated plugin yet; calling one throws.
import { pathToFileURL } from "node:url";

const listeners = new Map();
const cleanup = [];
let activated = false;

const send = (message) => {
  if (process.connected) process.send(message);
};
const errorOf = (error) => ({ t: "error", message: String(error?.message ?? error), ...(error?.code ? { code: String(error.code) } : {}) });
const nameOf = (event) => {
  if (typeof event?.name !== "string") throw new TypeError("event must be an object with a name");
  return event.name;
};
const unavailable = (what) => () => {
  throw new Error(`${what} is not available to an isolated plugin`);
};

function context(manifest, options) {
  return Object.freeze({
    manifest,
    options: Object.freeze({ ...options }),
    on(event, listener) {
      const name = nameOf(event);
      if (typeof listener !== "function") throw new TypeError("listener must be a function");
      const set = listeners.get(name) ?? new Set();
      if (set.size === 0) send({ t: "on", name });
      set.add(listener);
      listeners.set(name, set);
      let done = false;
      return () => {
        if (done) return;
        done = true;
        set.delete(listener);
        if (set.size === 0) {
          listeners.delete(name);
          send({ t: "off", name });
        }
      };
    },
    async emit(event, payload) {
      send({ t: "emit", name: nameOf(event), payload });
    },
    modify: unavailable("modify"),
    guard: unavailable("guard"),
    provide: unavailable("provide"),
    inject: unavailable("inject"),
    onDispose(fn) {
      if (typeof fn !== "function") throw new TypeError("onDispose needs a function");
      cleanup.push(fn);
    },
  });
}

async function activate({ entry, manifest, options }) {
  if (activated) throw new Error("already activated");
  activated = true;
  if ((manifest?.provides?.length ?? 0) > 0 || (manifest?.requires?.length ?? 0) > 0) {
    throw new Error("an isolated plugin cannot provide or require services yet");
  }
  const mod = await import(pathToFileURL(entry).href);
  const plugin = mod.default;
  if (typeof plugin?.activate !== "function") throw new Error("the default export has no activate()");
  await plugin.activate(context(manifest, options ?? {}));
  send({ t: "ready" });
}

async function deliver({ name, payload }) {
  for (const listener of [...(listeners.get(name) ?? [])]) {
    try {
      await listener(payload);
    } catch (error) {
      send(errorOf(error));
    }
  }
}

async function dispose() {
  for (const fn of cleanup.splice(0).reverse()) {
    try {
      await fn();
    } catch (error) {
      send(errorOf(error));
    }
  }
  listeners.clear();
  send({ t: "disposed" });
  process.disconnect?.();
}

process.on("message", (message) => {
  const run = message?.t === "activate" ? activate(message) : message?.t === "event" ? deliver(message) : message?.t === "dispose" ? dispose() : Promise.resolve();
  run.catch((error) => {
    send(errorOf(error));
    if (message?.t === "activate") process.exit(1);
  });
});

process.on("uncaughtException", (error) => {
  send(errorOf(error));
  process.exit(1);
});
process.on("unhandledRejection", (error) => {
  send(errorOf(error));
  process.exit(1);
});
