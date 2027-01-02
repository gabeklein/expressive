import type { Component } from '@expressive/mvc';

const REDIRECT = Symbol.for('@expressive/router#redirect');
const LOCATION = Symbol.for('@expressive/router#location');

type Branded = { [key: symbol]: unknown };

interface State {
  error?: Error;
  fresh?: boolean;
  self?: Component;
  given?: Record<string, unknown>;
  fallback?: Component.Node;
}

/** A pending `catch`, and the fallback to put back after it. */
interface Hold {
  error: unknown;
  at: unknown;
  fallback: Component.Node;
  shown: Component.Node;
  /** Content is back on screen, though a boundary in `failing` may yet pass an error up. */
  replaced?: boolean;
  failing: Set<Boundary>;
}

interface Boundary {
  /** The boundary around this one. */
  context: Boundary | null;
  hold?: Hold;
  gone?: boolean;
  state: State;
  props: { self: Component };
}

function isRedirect(error: unknown) {
  return !!(error as Branded | undefined)?.[REDIRECT];
}

/** Errors a boundary passed on rather than content throwing them. */
const PASSED = new WeakSet<object>();

function pass(error: unknown) {
  if (error instanceof Error) PASSED.add(error);
  return error;
}

function differs(a: Record<string, unknown>, b: Record<string, unknown> = {}) {
  return a !== b && Object.keys({ ...a, ...b }).some((key) => a[key] !== b[key]);
}

/**
 * Boundary state for a render - drops a caught error once the Component has new props, or a field
 * its render read changed. One which only swaps `fallback` is `catch` drawing, not new content.
 */
function derive({ self }: Boundary['props'], state: State): State {
  const { error, fresh } = state;
  const same = self === state.self;
  const given = self.props as Record<string, unknown>;
  const fallback = same ? state.fallback : self.fallback;
  const caught = error && !isRedirect(error);
  const changed = given === state.given
    ? !same && fallback === state.fallback
    : differs(given, state.given);
  const retry = caught && !fresh && changed;

  // Subscribes a Route, whose matched child may change without it.
  if (caught && !retry) void (self as Component & Branded)[LOCATION];

  return {
    self,
    fallback,
    given: same && !fresh ? state.given : given,
    fresh: false,
    error: retry ? undefined : error
  };
}

/** Call `catch` for an error, then `reset` once it settles - unless content replaced the error by then. */
function handle(on: Boundary, error: Error, reset: (next: State) => void) {
  const { self } = on.props;
  const { is } = self;
  const at = (is as Component & Branded)[LOCATION];
  const last = on.hold;
  const redirect = isRedirect(error);

  if (!redirect)
    for (let outer = on.context; outer; outer = outer.context)
      outer.hold?.failing.add(on);

  // Content failing again under a pending `catch` is one failure - a `catch` which updates what
  // renders it would otherwise never stop.
  if (last && last.at === at && !redirect && (!last.replaced || last.failing.size && PASSED.has(error))) {
    last.error = error;
    last.replaced = false;

    if (is.fallback !== last.shown) {
      last.fallback = is.fallback;
      is.fallback = last.shown;
    }

    return;
  }

  // One held for a redirect is still on screen until it lands.
  if (!redirect) release(on);

  const { fallback } = is;
  const hold = redirect ? last : on.hold = { error, at, fallback, shown: fallback, failing: new Set() };
  const caught = attempt(() => (self.props.catch || self.catch)!.call(self, error, is));

  if (hold && !redirect) hold.shown = is.fallback;

  const settle = (error?: Error) => {
    if (!redirect && on.hold !== hold) return;

    on.hold = undefined;

    if (!redirect && hold!.replaced) return;

    const next = hold ? hold.fallback : fallback;

    pass(error);
    reset({ error, fresh: true, fallback: next });
    is.set({ fallback: next }, true);
  };

  return caught.then(() => settle(), settle);
}

function attempt(run: () => Promise<void> | void) {
  try {
    return Promise.resolve(run());
  } catch (error) {
    throw pass(error);
  }
}

/** Follow what a commit left on screen - the error's fallback, or content in its place. */
function commit(on: Boundary) {
  const { hold, state: { error } } = on;

  if (error) {
    if (hold && hold.error === error) hold.shown = on.props.self.is.fallback;
    return;
  }

  for (let outer = on.context; outer; outer = outer.context)
    outer.hold?.failing.delete(on);

  if (hold) release(on);
}

/** Put back the fallback, keeping the hold while content inside is still failing. */
function release(on: Boundary) {
  const { hold, props: { self: { is } } } = on;

  if (!hold) return;

  if (!hold.replaced && is.fallback === hold.shown) is.fallback = hold.fallback;

  hold.replaced = true;
  hold.failing.forEach((inner) => inner.gone && hold.failing.delete(inner));

  if (!hold.failing.size) on.hold = undefined;
}

export { commit, derive, handle, isRedirect, pass };
export type { Boundary, Hold, State };
