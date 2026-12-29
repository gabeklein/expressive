import { listener, unwrap, watch } from '../observable';
import { defer, PENDING, Model, uid } from '../model';
import { apply, store } from '../store';

declare namespace def {
  /**
   * Runs on activation with `(key, instance, values)` - `this` is the instance.
   *
   * `values` is the live store of managed values. Return nothing for a side effect only, a function
   * to run on destroy, or a {@link def.Config} to define the property.
   */
  type Factory<T = any, M extends Model = any> = (
    this: M,
    key: Extract<Model.Field<M>, string>,
    thisArg: M,
    state: Model.Values<M>
  ) => def.Config<T> | (() => void) | void;

  /** Property definition - `value`, `get`, `set` and `enumerable`, plus `init` and `destroy` hooks. */
  interface Config<T = any> extends Model.Apply<T> {
    /** Runs on activation after constructor args - a returned promise holds `ready`, a throw fails activation. */
    init?: () => Promise<unknown> | void;

    /** Runs when the instance is destroyed. */
    destroy?: () => void;
  }

  interface Options<M extends Model = any> {
    /**
     * Decides what happens when a subclass redeclares a field claimed by `def(this)`.
     *
     * `next` is the subclass value, or the placeholder symbol of an instruction. Return nothing for the
     * default - start from a plain value, observe an instruction. Return `true` to discard the override,
     * with a warning, `false` to give up the field. A throw fails activation. Runs from the most derived
     * instruction down, so the base class decides last.
     */
    overridden?: (this: M, key: Extract<Model.Field<M>, string>, next: unknown) => boolean | void;
  }
}

const APPLY = new Map<unknown, [def.Factory, Model[], def.Options['overridden']] | null>();
const RESET = () => APPLY.clear();

/** Instructions claimed per field by `def(this)`, base class first. */
const CLAIMED = new WeakMap<Model, Map<string, symbol[]>>();

/**
 * Custom instruction - define a managed property from a factory run when the instance activates.
 *
 * Call only in a field initializer of a Model under construction - otherwise throws. Returns a
 * placeholder symbol, replaced on activation. One instruction per field - reusing it on another
 * Model throws, as does a `_` key. The returned config defines the property:
 * - `value` - initial value, set without an event. With neither `value` nor `get`, reads suspend until assigned.
 * - `get` - a function computes each read, given the subscriber or the instance, and `read` - the
 *   default read, which suspends until assigned and rejects with the destroy cause. `true` suspends
 *   while undefined; `false` reads `undefined`. Read from the config on every access.
 * - `set` - `false` makes it read-only. A function gets `(next, previous)` - throw `false` to
 *   reject, `true` to skip the event; a returned value replaces `next`.
 * - `enumerable` - default `true`.
 * - `init` - runs after constructor args; a returned promise holds `ready` and effects, like `async new()`.
 *
 * @example
 * ticks = def<number>((key, self) => {
 *   const timer = setInterval(() => self.ticks++, 1000);
 *   return { value: 0, destroy: () => clearInterval(timer) };
 * });
 */
function def<T>(factory: def.Factory<T>, options?: def.Options): [T] extends [void] ? unknown : T;

/**
 * Keep the instructions declared so far when a subclass redeclares their fields.
 *
 * Call in the constructor of the class declaring them, after `super()` - throws once active. A plain
 * value replaces the config's `value`; the factory finds it in `values[key]`. A replacing instruction
 * defines the field; the kept factory still runs, with `set` called for each value the field holds, as
 * an effect - `value` and `get` are unused. A field redeclared as `undefined` is not overridden.
 *
 * @example
 * constructor(...args: Model.Args) {
 *   super(...args);
 *   def(this);
 * }
 */
function def(self: Model): void;

function def(arg1: def.Factory | Model, options?: def.Options): unknown {
  if (arg1 instanceof Model) return claim(arg1);

  if (!PENDING.size || (PENDING.size == 1 && PENDING.has(RESET)))
    throw new Error(
      'Instruction created with no Model under construction.'
    );

  PENDING.add(RESET);

  const token = Symbol('field-' + uid());

  APPLY.set(token, [arg1, [...PENDING].filter((x) => x instanceof Model) as Model[], options?.overridden]);

  return token;
}

function claim(self: Model) {
  if (!PENDING.has(self))
    throw new Error(`def(this) must be called in a constructor - ${self} is already active.`);

  const claimed = CLAIMED.get(self) || new Map<string, symbol[]>();

  CLAIMED.set(self, claimed);

  for (const key of Object.keys(self)) {
    const value = (self as any)[key];
    const tokens = claimed.get(key) || [];

    if (APPLY.get(value) && !tokens.includes(value)) claimed.set(key, [...tokens, value]);
  }
}

/** Settle which instruction or value holds a field, asking claimed instructions most derived first. */
function resolve(self: Model, key: string, value: unknown) {
  const claims = (CLAIMED.get(self)?.get(key) || []).filter((x) => x !== value && APPLY.has(x));
  let winner = value === undefined && claims.length ? claims.pop() : value;
  let observers: symbol[] = [];
  let seed: [unknown] | undefined;

  for (const token of claims.reverse()) {
    const [, pending, overridden] = APPLY.get(token)!;
    const output = overridden?.call(self, key, winner);

    discard(self, pending);

    if (output === false) continue;

    if (!output && APPLY.has(winner)) {
      observers.push(token);
      continue;
    }

    if (output) console.warn(`${self}.${key} is kept by its base class - the override was discarded.`);

    seed = output ? undefined : [winner];
    observers = [];
    winner = token;
  }

  return { winner, observers, seed };
}

Model.on({
  setup(self) {
    const data = store(self) as Record<string, unknown>;

    function run(key: string, token: unknown) {
      const entry = APPLY.get(token);

      if (!entry)
        throw new Error(
          `${self}.${key} has an instruction applied to another Model.`
        );

      if (key[0] == '_')
        throw new Error(`${self}.${key} is unmanaged - instructions cannot apply to _ keys.`);

      const [instruction, pending] = entry;

      APPLY.set(token, null);
      discard(self, pending);

      const output = instruction.call(self, key, self, data as any);
      const desc = typeof output == 'function' ? { destroy: output } : output;

      if (desc?.destroy) listener(self, desc.destroy, null);
      if (desc?.init) defer(self, desc.init);

      return desc;
    }

    for (const key in self) {
      const property: PropertyDescriptor = Object.getOwnPropertyDescriptor(self, key) || {};

      if (!('value' in property)) continue;

      const { winner, observers, seed } = resolve(self, key, property.value);

      if (!APPLY.has(winner)) continue;

      delete (self as any)[key];
      if (seed) data[key] = seed[0];

      const desc = run(key, winner) || (seed && {});

      if (desc) {
        const kept: [unknown] | undefined = seed && key in data ? [data[key]] : undefined;

        if (kept) delete data[key];
        apply(self, key, desc, kept);
      }

      for (const token of observers) observe(self, key, run(key, token));
    }
  }
});

/** Pass each value of a field to the setter of an instruction it replaced. */
function observe(self: Model, key: string, config: def.Config | void) {
  let previous: unknown;

  if (typeof config?.set != 'function') return;

  watch(self, (current) => {
    const next = unwrap((current as any)[key]);
    const { set } = config;

    if (typeof set != 'function' || (next === undefined && previous === undefined)) return;

    try {
      set(next, previous);
    } catch (err) {
      if (typeof err != 'boolean') throw err;
    }

    previous = next;
  });
}

/**
 * Drop pending Models constructed after `self` and before the instruction -
 * products of its own initializers, discarded when this token replaced them.
 */
function discard(self: Model, pending: Model[]) {
  let seen = false;

  for (const item of pending)
    if (!seen) seen = item === self;
    else PENDING.delete(item);
}

/** `overridden` for an instruction no other value or instruction can stand in for. */
function fixed(this: Model, key: string): never {
  throw new Error(`${this}.${key} is claimed by its base class and cannot be redeclared.`);
}

export { def, fixed };
