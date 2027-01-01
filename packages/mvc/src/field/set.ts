import { listener, capture, observer } from '../observable';
import { event, Model, parent } from '../model';
import { REPORT } from '../dispatch';
import { access, compute, update } from '../store';
import { def, fixed } from './def';

declare namespace set {
  /**
   * Runs on each assignment with `(next, previous)` - throw `false` to reject, `true` to skip the event.
   *
   * Any other throw propagates to the assigner, value unchanged. A returned function runs on the next
   * assignment, with the new value, or with `null` when the instance is destroyed. Effects created
   * inside are released then too. Other return values, promises and `false` included, are ignored.
   * `this` is the instance. A write after destroy runs it still, ignoring
   * what it returns.
   */
  type Callback<T, S = any> = (
    this: S,
    next: T,
    previous: T
  ) => ((next: T | null) => void) | Promise<any> | void | boolean;

  /** Factory initializer - `this` is the instance. A declared parameter makes it a computed instead. */
  type Factory<T, S = any> = (this: S, property: string) => PromiseLike<T> | T;
}

/**
 * Required field with no initial value - reads suspend until it is assigned.
 *
 * Writable and non-enumerable. A read before assignment throws a Promise that is also
 * Error-shaped (`<instance>.<key> is not yet available.`) - it resolves on assignment and
 * rejects if the instance is destroyed. `onUpdate` runs on each assignment - see {@link set.Callback}.
 */
function set<T>(value?: undefined, onUpdate?: set.Callback<T>): T;

/**
 * Value from a factory, run once - lazily on first read, or on activation if `required` is `true`.
 *
 * Writable and non-enumerable - `readonly` rejects direct assignment only. A write before the factory
 * runs skips it; a write while async discards the result, settles suspended reads, drops a rejection
 * and releases a hold. `this` is the instance. The factory must declare no parameters -
 * one parameter makes it a computed. An async result (any thenable) suspends reads until resolved;
 * a rejection rethrows on later reads. A factory that suspends on another pending field re-runs
 * once it resolves. A synchronous throw rethrows to the reader - a lazy factory retries on the next read.
 * A thenable Model it returns, not yet active, activates owned by the instance and is destroyed once
 * it settles - unless it resolves to itself.
 * With `true` it runs after constructor args apply; while async it holds `ready`, effects and
 * `await set()`, and a rejection reports to `catch` as `setup`.
 * A synchronous throw from it fails activation - `new()` throws.
 *
 * @example
 * config = set(() => loadConfig());
 * user = set(async () => api.user(), true);
 */
function set<T>(factory: () => T | PromiseLike<NoInfer<T>>, required?: true): Awaited<T>;

/**
 * Lazy factory - with `false`, reads `undefined` while pending instead of suspending.
 *
 * Writable and non-enumerable. Runs on first read. The field updates when the result resolves, unless written first.
 * Passing `true` behaves as the required overload.
 */
function set<T>(
  factory: () => T | PromiseLike<NoInfer<T>>,
  required: boolean
): Awaited<T> | undefined;

/**
 * Writable field seeded by a factory on activation - `onUpdate` runs for the seed and each assignment.
 *
 * Non-enumerable. The factory runs on activation, not on first read. Its result is assigned through
 * `onUpdate` with `previous` undefined. An async result suspends reads until resolved, then
 * overwrites any value assigned meanwhile. See {@link set.Callback}.
 */
function set<T>(
  factory: () => T | PromiseLike<NoInfer<T>>,
  onUpdate: set.Callback<Awaited<T>>
): Awaited<T>;

/**
 * Computed field - re-derives when a managed property it reads updates; the instruction form of a getter.
 *
 * Arity selects this form - the function must declare a parameter; `set(() => x)` is a one-shot
 * factory. Receives the instance as `this` and first argument - arrow functions work. Computes on
 * first read. Enumerable and read-only, like a getter. A subclass may narrow its type with `declare`,
 * which a getter does not allow. A throw on first compute warns and rethrows; later throws report to
 * `catch` as `getter`. Returning a thenable other than a Model throws a TypeError - for async data
 * use a factory or an effect.
 *
 * @example
 * class Person extends Model {
 *   first = 'John';
 *   last = 'Doe';
 *   full = set((self: Person) => `${self.first} ${self.last}`);
 * }
 */
function set<T, S = any>(compute: (this: S, self: S) => T): T;

// TODO: if onUpdate is not defined, should this have behavior unique to simple assignment?
// I'm thinking default behavior should be to assign value directly to property, without triggering any additional updates.
// All this requires is a default callback which throws true, silent updates are already implemented.
/**
 * Writable default, hidden from enumeration - unlike plain assignment.
 *
 * Non-enumerable - excluded from `Object.keys`, spread and `ref(this)`; still in `get()` snapshots.
 * A Promise or other thenable throws a TypeError on activation - pass a factory. A function is taken
 * as a factory or computed, never stored. `onUpdate` runs on each assignment - see {@link set.Callback}.
 *
 * @example
 * name = set('', (next) => {
 *   if (next.length > 50) throw false;
 * });
 */
function set<T>(
  value: T extends { then(...args: any[]): any } ? never : T,
  onUpdate?: set.Callback<T>
): T;

function set<T = any>(value?: unknown, argument?: unknown): any {
  let observed = false;

  function overridden(this: Model, key: string, next: unknown) {
    if (typeof next == 'symbol') {
      observed = typeof argument == 'function';
      return observed ? undefined : false;
    }

    if (typeof value == 'function' && value.length > 0) fixed.call(this, key);
  }

  return def<T>((key, subject, state) => {
    if (typeof value != 'function' && thenable(value))
      throw new TypeError(
        `Direct promises and thenables are not supported in set(${subject}.${key}). Use a factory - its result is awaited.`
      );

    if (typeof value == 'function' && value.length > 0) {
      compute(subject, key, function (this: unknown, self: unknown) {
        const output = value.call(this, self);

        if (thenable(output) && !(output instanceof Model)) {
          if (output instanceof Promise) output.catch(() => {});

          throw new TypeError(
            `${subject}.${key} is a computed and returned a Promise - a computed can't be async. Use a factory set(() => ...) or an effect.`
          );
        }

        return output;
      });
      return;
    }

    const config: def.Config = {
      enumerable: false,
      set: false
    };

    let owned = true;
    let release: (() => void) | undefined;

    // One-shot factory
    const given = observed || key in state;

    if (typeof value == 'function' && !given) {
      const factory = () => {
        if (!owned) return;

        const output = value.call(subject, key);
        return output instanceof Model && thenable(output) ? interim(subject, output) : output;
      };

      function init() {
        if (!owned) return;

        const output = attempt(factory);

        if (owned) config.get = argument === false ? false : undefined;

        function assign(next: any, silent?: boolean) {
          if (typeof argument == 'function') subject[key] = next;
          else if (owned) update(subject, key, next, silent, true);
        }

        if (output instanceof Promise) {
          output.then((next) => {
            if (observer(subject) !== null) assign(next);
          }, (error) => {
            if (!owned || observer(subject) === null) return;
            event(subject, key);
            config.get = () => {
              throw error;
            };
          });

          if (!owned) return argument ? undefined : subject[key];

          if (argument === true)
            return Promise.race([
              output.catch((err) => {
                if (owned && observer(subject) !== null)
                  REPORT.as('setup', subject, err, key);
              }),
              new Promise<void>((resolve) => (release = resolve))
            ]);

          if (argument === undefined)
            return access(subject, key, true);
        } else {
          assign(output, true);
        }

        if (!argument) return subject[key];
      }

      if (argument) config.init = init;
      else config.get = init;
    } else if (value !== undefined && !given) {
      config.value = value;
    }

    if (typeof argument == 'function') {
      let unset: ((next: T | null) => void) | undefined;

      const clear = (next: T | null) => {
        const done = unset;

        unset = undefined;
        done?.(next);
      };

      config.destroy = () => clear(null);
      config.set = (value: any, previous: any) => {
        const late = observer(subject) === null;

        capture((release) => {
          const returns = argument.call(subject, value, previous);

          if (late) return release();

          clear(value);

          unset = (next) => {
            if (typeof returns == 'function') returns(next);
            release();
          };

          if (observer(subject) === null) clear(null);
        });
      };
    } else
      config.set = () => {
        owned = false;
        config.get = undefined;
        config.set = undefined;
        release?.();
      };

    return config;
  }, { overridden });
}

function attempt(fn: () => any): any {
  function retry(err: unknown) {
    if (err instanceof Promise) return err.then(compute);
    else throw err;
  }

  function compute(): any {
    try {
      const output = fn();

      return thenable(output) ? Promise.resolve(output).catch(retry) : output;
    } catch (err) {
      return retry(err);
    }
  }

  return compute();
}

function interim(owner: Model, model: Model) {
  if (!parent(model, owner)) return model;

  const drop = () => event(model, null);
  const release = listener(owner, drop, null);
  const settled = Promise.resolve(model);

  event(model);

  settled.then(
    (result) => result !== model && (release(), drop()),
    () => (release(), drop())
  );

  return settled;
}

function thenable(value: unknown): value is PromiseLike<unknown> {
  return typeof (value as any)?.then == 'function';
}

export { set };
