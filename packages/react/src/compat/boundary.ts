import { Component } from '@expressive/mvc';

import type { ComponentChildren } from 'preact';
import { Component as PreactComponent } from 'preact/compat';

import { commit, derive, handle, listen, locate, type Hold, type State } from '../hold';

export class ErrorBoundary extends PreactComponent<{
  self: Component;
  children: ComponentChildren;
}> {
  state: State = {};
  hold?: Hold;
  caught?: Error;
  recovering = false;

  static getDerivedStateFromProps = derive;

  // Note: error state is assigned here rather than via a static
  // getDerivedStateFromError. Preact's catch-error walk would otherwise
  // remember the dirtiness caused by gDSFE and treat a throw from
  // componentDidCatch as handled at the next ancestor instead of
  // propagating it to the next boundary up.
  componentDidCatch(error: Error) {
    // A throw while still recovering means the previous catch did not fix
    // the problem - propagate. (React reaches the equivalent state through a
    // synchronous re-render throwing in `render` while `recovering` is set;
    // preact re-renders asynchronously, after `recovering` already cleared,
    // so the failed recovery must be detected here. Thrown errors from
    // componentDidCatch continue up the boundary chain in preact.)
    if (this.recovering) throw error;

    this.caught = error;
    this.setState({ error, fresh: true, settling: true, at: locate(this.props.self.is) }, () => listen(this, error));

    // Reset on a macrotask: preact schedules re-renders on microtasks, so a
    // catch which resolves while render still throws would otherwise starve
    // the event loop (React schedules work through its scheduler instead).
    handle(this, error, (next) => void setTimeout(() => {
      this.recovering = true;
      this.setState(next);
    }));
  }

  componentDidUpdate() {
    this.recovering = false;
    // Preact runs this for the pass that threw too, before the error is in `state`.
    if (!this.caught) commit(this);
  }

  render() {
    const { error } = this.state;

    if (error === this.caught) this.caught = undefined;
    if (!error) return this.props.children;
    if (this.recovering) throw error;
    return this.props.self.fallback;
  }
};
