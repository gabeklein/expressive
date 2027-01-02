import { Component } from '@expressive/mvc';
import React from 'react';
import { Context } from './context';
import { commit, derive, handle, isRedirect, pass, type Boundary, type Hold, type State } from './hold';

interface Entry {
  committed?: boolean;
  context: Context;
  commit: () => void;
  remove: () => void;
};

/** In-flight render attempts by tree position, per ambient context.
 *  When one commits, older uncommitted attempts at its slot are provably dead. */
const SLOTS = new WeakMap<Context, Map<string, Set<Entry>>>();

/**
 * React's attempt lifecycle: fiber-keyed stacking so a superseded (uncommitted)
 * render attempt at a tree position is discarded when a later one commits.
 */
export function dedupe(on: Component, context: Context) {
  let slots = SLOTS.get(context.parent!);
  if (!slots) SLOTS.set(context.parent!, (slots = new Map()));

  // key/index path to root: stable across render attempts of this element
  let slot = '';
  for (let f = (on as any)._reactInternals; f; f = f.return)
    slot += (f.key ?? f.index) + '.';

  let list = slots.get(slot);
  if (!list) slots.set(slot, (list = new Set()));

  const entry: Entry = {
    context,
    commit() {
      entry.committed = true;

      for (const e of list) {
        if (e === entry) break;
        if (e.committed) continue;
        e.context.pop();
        list.delete(e);
      }
    },
    remove() {
      list.delete(entry);
    }
  };

  list.add(entry);
  return entry;
};

const HOLD = Symbol.for('@expressive/router#hold-redirect');

type Branded = { [key: symbol]: unknown };

const Enclosing = React.createContext<Boundary | null>(null);

export class ErrorBoundary extends React.Component<{
  self: Component;
  children: React.ReactNode;
}> {
  static contextType = Enclosing;
  declare context: Boundary | null;

  state: State = {};
  hold?: Hold;
  gone = false;
  recovering = false;
  mounted = false;
  holding = new Map<Error, Promise<void>>();

  static getDerivedStateFromProps = derive;

  static getDerivedStateFromError(error: Error) {
    return { error, fresh: true };
  }

  componentDidCatch(error: Error) {
    this.handle(error);
  }

  handle(error: Error) {
    return handle(this, error, (next) => {
      this.recovering = true;
      this.setState(next);
    });
  }

  componentDidMount() {
    this.mounted = true;
    this.gone = false;
  }

  componentDidUpdate() {
    this.recovering = false;
    commit(this);
  }

  componentWillUnmount() {
    this.mounted = false;
    this.gone = true;
  }

  render() {
    const { error } = this.state;

    if (!error) return React.createElement(Enclosing.Provider, { value: this }, this.props.children);
    if (this.recovering) throw pass(error);
    if (!this.holds(error)) return this.props.self.fallback;

    let pending = this.holding.get(error);

    if (!pending) {
      const done = () => this.holding.delete(error);

      pending = Promise.resolve().then(() => this.handle(error));
      this.holding.set(error, pending);
      pending.then(done, done);
    }

    throw pending;
  }

  holds(error: Error) {
    return this.mounted && isRedirect(error) && (this.props.self as Component & Branded)[HOLD] &&
      (this as any)._reactInternals.mode & Number(!!React.startTransition);
  }
};
