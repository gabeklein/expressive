import type { Component } from '@expressive/mvc';
import { watch } from '@expressive/mvc/observable';
import { pending } from '@expressive/mvc';
import type { Context } from './context';
import { refresh, writer, type Caused } from './writer';

interface Settle {
  waiting?: (() => void)[];
  claim(): void;
  release(): void;
}

interface Setup extends Caused {
  rendered: number;
  revision: number;
  mounted?: boolean;
  fresh?: boolean;
  getRevision?: () => number;
  lapsed?: boolean;
  commit?: () => (() => void) | void;
  release?: (() => void) | void;
  teardown?: () => void;
}

interface Hook<T> extends Setup {
  queued?: boolean;
  update?: Weak<(next: (previous: number) => number) => void>;
  output: T;
}

interface Weak<T> {
  deref(): T | undefined;
}

export const Runtime = {} as {
  /** Host own-property keys to trap out of observed state; assigned by each adapter. */
  ignore: string[];
  createElement(type: any, props?: any, ...children: any[]): any;
  createContext<T>(value: T): any;
  useContext(context: any): any;
  useState<S>(initial: S | (() => S)): [S, (next: (previous: S) => S) => void];
  useEffect(effect: () => (() => void) | void, deps?: any[]): void;
  useRef<T>(initial: T): { current: T };
  /** Non-urgent bracket a subscriber replays through; absent where the host
   *  cannot defer, which keeps normal timing. */
  startTransition?(work: () => void): void;
  /** Consumed for pre-commit revision validation; absent where commits
   *  cannot interleave with writes. */
  useSyncExternalStore?(
    subscribe: (notify: () => void) => () => void,
    getSnapshot: () => number,
    getServerSnapshot?: () => number
  ): number;
  /** Lifecycle of a Component's `context`, where unmounted hooks do not decide it; `remove` pops it. */
  dedupe?(from: Component, context: Context): { commit(): void; remove(): void };
  /** Whether the host is certainly not rendering, so a hook probe would only throw - and may log. `undefined` when the host cannot tell. */
  idle(): boolean | undefined;
  /** Host error-boundary component, wrapping a Component whose `catch` is set. */
  ErrorBoundary: unknown;
  Suspense: any;
};

const noop = () => () => {};

export function useFactory<T extends object>(factory: () => T) {
  const ref = Runtime.useRef<T | null>(null);
  return ref.current || (ref.current = factory());
}

/**
 * Returns a claim on the update being replayed, held until this hook commits
 * carrying it - or until unmount, where it never will. Keyed on `tick` so an
 * urgent commit in the meantime, which leaves the deferred update queued, does
 * not release it.
 */
export function useSettle(tick: number) {
  const ref = Runtime.useRef<Settle | null>(null);
  const settle = ref.current || (ref.current = {
    claim() {
      const held = pending();

      if (held) (settle.waiting ||= []).push(held);
    },
    release() {
      const { waiting } = settle;

      if (!waiting) return;
      settle.waiting = undefined;

      for (const held of waiting) held();
    }
  });

  Runtime.useEffect(() => {
    settle.release();
    return settle.release;
  }, [tick]);

  return settle.claim;
}

/**
 * Run `init` once for the life of a hook and clean up when it unmounts, safe
 * under React StrictMode, which repeats the state initializer and replays effects
 * on mount and on each Suspense reveal. There, and after a render not yet
 * committed - Fast Refresh re-running effects - cleanup defers a microtask, and
 * is dropped if the effect runs again. `reset` invalidates the rendered value so
 * in-flight render attempts revalidate.
 *
 * @returns The hook's own record, plus the render counter and its setter.
 */
export function useSetup<T extends Setup>(
  init: (self: T, reset: () => void) => () => (() => void) | void,
  teardown?: () => void
) {
  const { current } = Runtime.useRef({ rendered: 0, revision: 0 } as T);

  const [tick, update] = Runtime.useState(() => {
    if (!current.rendered)
      current.commit = init(current, () => {
        current.revision++;
        current.cause = writer();
      });

    return current.rendered++;
  });

  useReap(current, teardown);

  const getRevision = (current.getRevision ||= () => current.revision);

  current.fresh = true;

  Runtime.useSyncExternalStore?.(noop, getRevision, getRevision);

  Runtime.useEffect(() => {
    current.fresh = false;
  });

  Runtime.useEffect(() => {
    current.mounted = true;
    current.lapsed = false;

    if (current.commit) {
      current.release = current.commit();
      current.commit = undefined;
    }

    return () => {
      if (!current.fresh && current.rendered < 2) return release(current);

      current.lapsed = true;

      queueMicrotask(() => {
        if (!current.lapsed) return;
        current.lapsed = false;
        release(current);
      });
    }
  }, []);

  return [current, tick, update] as const;
}

function release(setup: Setup) {
  setup.release?.();
  setup.teardown?.();
}

let reaper: FinalizationRegistry<() => void> | null | undefined;

/** Run `callback` once `token` is garbage collected - never, if `callback` leads to it. */
export function onDrop(token: object, callback: () => void) {
  if (reaper === undefined)
    reaper = typeof FinalizationRegistry == 'function'
      ? new FinalizationRegistry((callback) => callback())
      : null;

  reaper?.register(token, callback);
}

function useReap(setup: Setup, teardown?: () => void) {
  const token = Runtime.useRef<object | null>(null);

  if (!teardown || setup.teardown) return;

  setup.teardown = teardown;

  onDrop((token.current = {}), () => setup.mounted || setup.teardown!());
}

export function weak<T extends object>(value: T): Weak<T> {
  return typeof WeakRef == 'function' ? new WeakRef(value) : { deref: () => value };
}

export function useWeak<T extends object>(value: T) {
  const ref = Runtime.useRef<Weak<T> | null>(null);
  return (ref.current ||= weak(value));
}

/**
 * Mount-effect with a refreshable return value. Publishing a value before mount
 * defers the update to it, and one published after claims the update being
 * replayed until this hook commits carrying it.
 *
 * @returns Latest value published via the setter (`undefined` until set).
 */
export function useHook<T = void>(
  callback: (
    refresh: (next: T) => void,
    reset: () => void
  ) => () => (() => void) | void,
  teardown?: () => void
) {
  const [current, tick, update] = useSetup<Hook<T>>((self, reset) => {
    const update = () => self.update!.deref()!((x) => x + 1);
    const mount = callback((next) => {
      self.output = next;

      if (self.mounted) {
        claim();
        refresh(self, update);
      }
      else if (self.update) self.queued = true;
    }, reset);

    return () => {
      const cleanup = mount();

      if (self.queued) {
        self.queued = false;
        update();
      }

      return cleanup;
    };
  }, teardown);

  const claim = useSettle(tick);

  current.update ||= weak(update);

  return current.output;
}

export function useWatch<T extends object>(
  from: T,
  mount?: () => (() => void) | void,
  teardown?: () => void
) {
  const held = useFactory<(() => void)[]>(() => []);

  return useHook<T>((refresh, reset) => {
    held.push(watch(from, (current) => {
      refresh(current);

      return (update) => {
        if (update === true) reset();
      };
    }, false, Runtime.startTransition));

    return () => {
      const cleanup = mount?.();

      return () => {
        held[0]();
        if (typeof cleanup == 'function') cleanup();
      };
    };
  }, () => {
    held[0]();
    teardown?.();
  }) ?? from;
}
