import type { Component } from '@expressive/mvc';

const REDIRECT = Symbol.for('@expressive/router#redirect');
const LOCATION = Symbol.for('@expressive/router#location');

type Branded = { [key: symbol]: unknown };

interface State {
  error?: Error;
  fresh?: boolean;
  self?: Component;
  given?: object;
  fallback?: Component.Node;
}

/** What a pending `catch` was called for, and the fallback to put back after it. */
interface Hold {
  error: unknown;
  at: unknown;
  fallback: Component.Node;
  shown: Component.Node;
}

interface Boundary {
  hold?: Hold;
  recovering: boolean;
  state: State;
  props: { self: Component };
}

function isRedirect(error: unknown) {
  return !!(error as Branded | undefined)?.[REDIRECT];
}

/**
 * Boundary state for a render - drops a caught error once the Component has new props, or a field
 * its render read changed. One which only swaps `fallback` is `catch` drawing, not new content.
 */
function derive({ self }: Boundary['props'], state: State): State {
  const { props: given } = self;
  const { error, fresh } = state;
  const fallback = self === state.self ? state.fallback : self.fallback;
  const caught = error && !isRedirect(error);

  const changed = given !== state.given || self !== state.self && fallback === state.fallback;
  const retry = caught && !fresh && changed;

  // Subscribes a Route, whose matched child may change without it.
  if (caught && !retry) void (self as Component & Branded)[LOCATION];

  return { self, given, fallback, fresh: false, error: retry ? undefined : error };
}

/** Call `catch` for an error, then `reset` once it settles - unless the error is gone by then. */
function handle(on: Boundary, error: Error, reset: (next: State) => void) {
  const { self } = on.props;
  const { is } = self;
  const at = (is as Component & Branded)[LOCATION];
  const last = on.hold;
  const redirect = isRedirect(error);

  if (last && last.at === at && String(last.error) === String(error)) {
    last.error = error;

    if (is.fallback !== last.shown) {
      last.fallback = is.fallback;
      is.fallback = last.shown;
    }

    return;
  }

  // One held for a redirect is still on screen until it lands.
  if (!redirect) release(on);

  const { fallback } = is;
  const hold = redirect ? last : on.hold = { error, at, fallback, shown: fallback };
  const caught = Promise.resolve((self.props.catch || self.catch)!.call(self, error, is));

  if (hold && !redirect) hold.shown = is.fallback;

  const settle = (error?: Error) => {
    if (!redirect && on.hold !== hold) return;

    const next = hold ? hold.fallback : fallback;

    on.hold = undefined;
    reset({ error, fresh: true, fallback: next });
    is.set({ fallback: next }, true);
  };

  return caught.then(() => settle(), settle);
}

/** Follow what a commit left on screen - the error's fallback, or content in its place. */
function commit(on: Boundary) {
  const { hold, state: { error } } = on;

  if (!error) release(on);
  else if (hold && hold.error === error) hold.shown = on.props.self.is.fallback;
}

function release(on: Boundary) {
  const { hold, props: { self: { is } } } = on;

  if (!hold) return;

  on.hold = undefined;

  if (is.fallback === hold.shown) is.fallback = hold.fallback;
}

export { commit, derive, handle, isRedirect };
export type { Hold, State };
