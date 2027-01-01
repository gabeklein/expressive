import { CAUSE, REPORT } from './dispatch';
import { event, listener, Observer, observer, touch, unwrap, watch } from './observable';

type Key = Observer.Event;

type Config<T = any, S = any> = {
  value?: T;
  get?: ((source: S, read: () => T) => T) | boolean;
  set?: ((value: T, previous: T) => T | void) | boolean;
  enumerable?: boolean;
};

const define = Object.defineProperty;

const STORE = new WeakMap<object, Record<Key, unknown>>();

/** Counts computed values going stale, so a read rechecks what it derives from only after one did. */
let STALE = 0;

/** Collects how to refresh each computed value read by the one now running. */
let READS: Set<() => void> | undefined;

/** Receives values written through a managed accessor, for an owner to adopt. */
const HELD = {
  adopt(target: object, key: Key, value: unknown): void { }
};

/** Currently accumulating export. Stores real values of placeholder properties such as ref() or child states. */
let EXPORT: Map<any, any> | undefined;

function store(target: object) {
  let data = STORE.get(target);

  if (!data) STORE.set(target, (data = {}));

  return data;
}

function entries(target: object) {
  return Object.entries(store(target));
}

/** Manage own configurable values of an object - `_` keys and `then` stay plain. */
function manage(target: object) {
  for (const key in target) {
    const desc: PropertyDescriptor = Object.getOwnPropertyDescriptor(target, key) || {};

    if (!('value' in desc) || !desc.configurable) continue;

    if (key[0] == '_' || key == 'then') unmanaged(target, key, desc.value);
    else apply(target, key, desc);
  }
}

function unmanaged(target: object, key: string, value: unknown) {
  define(target, key, {
    configurable: true,
    enumerable: false,
    get: () => value,
    set: (next) => { value = next }
  });
}

/** Define a managed, reactive property using a descriptor config. `seed` replaces the config's value. */
function apply(target: object, key: string, config: Config, seed?: [unknown]) {
  const read = () => access(target, key);

  function set(value: unknown, silent?: boolean) {
    update(target, key, value, silent, true);
  }

  define(target, key, {
    configurable: true,
    enumerable: config.enumerable !== false,
    get(this: object) {
      const value =
        typeof config.get == 'function'
          ? config.get(this, read)
          : access(target, key, config.get);

      return touch(this, key, value);
    },
    set(next: any, silent?: boolean) {
      if (config.set === false)
        throw new Error(`${target}.${String(key)} is read-only.`);

      if (typeof config.set == 'function')
        try {
          const output = config.set(next, store(target)[key]);
          if (output !== undefined) next = output;
        } catch (err: unknown) {
          if (err === false) return;
          if (err === true) {
            set(next, true);
            return;
          }
          throw err;
        }

      set(next, silent);
    }
  });

  if (seed) set(seed[0], true);
  else if ('value' in config) set(config.value, true);
}

/**
 * Install a reactive computed property, derived from `getter`.
 *
 * The getter is invoked with the tracking proxy as both `this` and its first argument;
 * reads of managed properties through it create subscriptions. Result is cached and
 * emits a keyed event when stale.
 */
function compute(target: object, key: string, getter: (self: any) => unknown) {
  const data = store(target);
  let reads = new Set<() => void>();
  let checked = STALE;
  let stale = false;
  let reset: () => void;
  let isAsync: boolean;
  let suspended = false;
  let known = false;
  let failed: { error: unknown } | undefined;
  let waiting: Promise<unknown> | undefined;
  let proxy: any;

  const connect = () => {
    reset = watch(
      target,
      (current) => {
        proxy = current;

        run(!isAsync);

        return (didUpdate) => {
          if (didUpdate) {
            stale = true;
            STALE++;
            event(target, key, true);
          }
        };
      },
      false
    );
  };

  const run = (initial?: boolean) => {
    const outer = READS;
    let next: unknown;

    stale = false;
    failed = undefined;
    waiting = undefined;
    reads = new Set();
    READS = reads;

    try {
      next = getter.call(proxy, proxy);
    } catch (err) {
      if (err instanceof Promise) {
        if (initial) {
          suspended = true;
          throw err;
        }

        const retry = () => {
          if (waiting === err && observer(target) !== null) run();
        };

        waiting = err;
        err.then(retry, retry);

        if (!known) suspended = true;
        if (suspended) return;
      } else if (known) REPORT.as('getter', target, err, key);
      else {
        if (initial) console.warn(`An exception was thrown while initializing ${target}.${key}.`);

        failed = { error: err };

        if (!initial) event(target, key);

        suspended = false;
        return;
      }
    } finally {
      READS = outer;
    }

    known = true;
    suspended = false;
    update(target, key, next, !isAsync);
  };

  /** Recompute if stale - told so, or made so here by a computed value it read. */
  const refresh = () => {
    if (checked === STALE) return;

    checked = STALE;
    reads.forEach((read) => read());

    if (!stale || observer(target) === null) return;

    reset();
    connect();
  };

  const get = (source: object) => {
    READS?.add(refresh);

    if (!proxy) {
      if (observer(target) === null) return data[key];

      connect();
      isAsync = true;
    }

    refresh();

    if (failed && observer(target) !== null) {
      touch(source, key);
      throw failed.error;
    }

    return access(target, key, suspended);
  }

  apply(target, key, { get, set: false, enumerable: true });
}

/**
 * Read a managed value. Where required and not yet set, throws a promise
 * which resolves once it is - suspense.
 */
function access(target: object, property: string, required?: boolean) {
  const data = store(target);

  if (property in data || required === false) {
    const value = data[property];

    if (value !== undefined || !required) return value;
  }

  if (observer(target) === null) return undefined;

  const error = new Error(`${target}.${property} is not yet available.`);
  const promise = new Promise<any>((resolve, reject) => {
    listener(target, (key) => {
      if (key === property) {
        resolve(data[key]);
        return null;
      }

      if (key === null) {
        reject(CAUSE.has(target) ? CAUSE.get(target) : new Error(`${target} is destroyed.`));
      }
    });
  });

  throw Object.assign(promise, {
    toString: () => String(error),
    name: 'Suspense',
    message: error.message,
    stack: error.stack
  });
}

/**
 * Update a managed value and notify listeners.
 *
 * A destroyed target stores the write without dispatch, reports it unless `silent`, and returns `false`.
 */
function update<T>(
  target: object,
  key: Key,
  value: T,
  silent?: boolean,
  own?: boolean
) {
  const data = store(target);

  value = unwrap(value);

  if (observer(target) === null) {
    if (!silent) REPORT.as('dead', target, new Error(`Tried to update ${target}.${String(key)} but state is destroyed.`), String(key));
    data[key] = value;
    return false;
  }

  if (key in data && value === data[key]) return false;

  data[key] = value;

  if (!silent) event(target, key);

  if (own) HELD.adopt(target, key, value);

  return true;
}

const OMIT = {};

/** Exported form of a value - what its parameterless `get()` returns, else itself; `OMIT` when that call throws `false`. */
function exported(value: any) {
  if (value && (typeof value == 'object' || typeof value == 'function') && 'get' in value) {
    const { get } = value;

    if (typeof get == 'function' && !get.length)
      try {
        return get.call(value);
      } catch (error) {
        if (error === false) return OMIT;
        throw error;
      }
  }

  return value;
}

/** Export current values, drilling into any whose `get` takes no parameters and omitting any whose `get` throws `false`. Recursive references reuse one export. */
function values(target: object) {
  const values = {} as any;
  let notRecursive;

  if (!EXPORT) {
    notRecursive = true;
    EXPORT = new Map();
  }

  try {
    EXPORT.set(target, values);

    for (let [key, value] of entries(target)) {
      if (EXPORT.has(value)) value = EXPORT.get(value);
      else if ((value = exported(value)) === OMIT) continue;

      values[key] = value;
    }
  } finally {
    if (notRecursive) EXPORT = undefined;
  }

  return Object.freeze(values);
}

export type { Config };
export { access, apply, compute, entries, exported, HELD, manage, OMIT, store, update, values };
