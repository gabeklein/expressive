import { Context, Component } from '@expressive/mvc';
import { onDrop, Runtime, useFactory, weak } from './runtime';

let shared: any;
let holds: any;

/**
 * Lazily-created context carrying the active {@link Context} down the tree.
 * Lazy because the framework's `createContext` arrives via {@link Runtime},
 * which an adapter's entry populates at load - after this module evaluates.
 */
function Layers() {
  return shared || (shared = Runtime.createContext(Context.root));
}

/** Read the ambient {@link Context} from the nearest Layers provider. */
function useAmbient() {
  return Runtime.useContext(Layers());
}

/** Finds what `Context.root` provides, but keeps a request's contexts, and what looks up through them, off it. */
function requestRoot() {
  return Object.assign(new Context(), {
    provide: Context.root.provide,
    pop(this: Context) {
      this.provide = new Map();
      Context.prototype.pop.call(this);
    }
  });
}

function Holds() {
  return holds || (holds = Runtime.createContext(undefined));
}

/**
 * Give `context` to the request rendering it, returning what the request's components share.
 *
 * React's stream drops a component's hooks once it has output, but keeps what it provides while
 * anything beneath waits. Nothing global refers to the context, so it goes with the request - or
 * is popped then, where a timer or a shared instance still leads to it.
 */
function useRequest(context: Context) {
  const outer: object | undefined = Runtime.useContext(Holds());

  return useFactory(() => {
    const hold = outer || {};

    popAfter(hold, context);

    return hold;
  });
}

/** Apart from the hook, whose scope would lead the callback back to `hold`. */
function popAfter(hold: object, context: Context) {
  const ref = weak(context);

  onDrop(hold, () => ref.deref()?.pop());
}

/** Wrap `children` in a {@link Layers} provider carrying `context`, and any `hold`, down the tree. */
function createProvider(context: Context, children: any, hold?: object) {
  if (hold)
    children = Runtime.createElement(Holds().Provider, { value: hold, children });

  return Runtime.createElement(Layers().Provider, { value: context, children });
}

// Class components consume the active Context through the host's `contextType`
Object.defineProperty(Component, 'contextType', { configurable: true, get: Layers });

export { Context, createProvider, requestRoot, useAmbient, useRequest };
