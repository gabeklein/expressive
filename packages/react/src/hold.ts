import type { Component } from '@expressive/mvc';

const REDIRECT = Symbol.for('@expressive/router#redirect');
const LOCATION = Symbol.for('@expressive/router#location');

type Branded = { [key: symbol]: unknown };

interface State {
  error?: Error;
  /** Set with an error, so the render showing it is not taken for a change. */
  fresh?: boolean;
  /** `catch` was just called - what it changes is not taken for new content, or it could loop. */
  settling?: boolean;
  self?: Component;
  given?: Record<string, unknown>;
  fallback?: Component.Node;
  at?: unknown;
}

/** A pending `catch`, and the fallback to put back after it. */
interface Hold {
  error: unknown;
  at: unknown;
  fallback: Component.Node;
  shown: Component.Node;
}

interface Boundary {
  hold?: Hold;
  state: State;
  props: { self: Component };
  setState(next: State): void;
}

function isRedirect(error: unknown) {
  return !!(error as Branded | undefined)?.[REDIRECT];
}

function differs(a: Record<string, unknown>, b: Record<string, unknown> = {}) {
  return a !== b && Object.keys({ ...a, ...b }).some((key) => a[key] !== b[key]);
}

/**
 * Boundary state for a render - drops a caught error once the Component has new props, a field its
 * render read changed, or its Route moved. Only swapping `fallback` is `catch` drawing, not new content.
 */
function derive({ self }: Boundary['props'], state: State): State {
  const { error, fresh, settling } = state;
  const same = self === state.self;
  const given = self.props as Record<string, unknown>;
  const fallback = same ? state.fallback : self.fallback;
  const caught = error && !isRedirect(error);

  // Subscribes a Route, whose matched child may change without it.
  const at = caught ? (self as Component & Branded)[LOCATION] : undefined;
  const moved = at !== state.at;
  const changed = given === state.given
    ? !same && fallback === state.fallback
    : differs(given, state.given);

  const retry = caught && !fresh && (moved || changed && !settling);

  return {
    self,
    fallback,
    at,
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

  // After what `catch` changed has been queued to render, so that is part of this update or before it.
  if (!redirect)
    setTimeout(() => {
      if (on.state.error === error) on.setState({ fresh: true, settling: false });
    });

  if (last && last.at === at && !redirect) {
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
    reset({ error, fresh: true, settling: false, fallback: next });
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
