import { Component, Context as Scope, unbind } from '@expressive/mvc';
import { createProvider, requestRoot, useRequest, type Context } from './context';
import { Runtime, useFactory, useWatch } from './runtime';
import { rendered, subcomponent } from './styling';
import { settle, writing, type Writer } from './writer';

declare module '@expressive/mvc' {
  interface Component {
    /** @deprecated Only to satisfy host JSX. Use `this.get(Model)` instead. */
    readonly context: Context;
    /** @deprecated Only to satisfy host JSX. Use `this.get()` instead. */
    readonly state: {};
    /** @deprecated Does not exist - declared to satisfy host JSX. Assign fields, or use `this.set({})`. */
    setState(...args: never): void;
    /** @deprecated Does not exist - declared to satisfy host JSX. Use `this.set(key)`. */
    forceUpdate(...args: never): void;
  }
}

// Host-agnostic seams: `state` is a read-only values bag; `context`'s setter
// pushes a child context, registers the instance for teardown, and installs its
// per-instance render host. Host-specific descriptors stay in each adapter.
const PLACING = new WeakMap<Component, { placed: Promise<void>; place(): void }>();

// React writes `refs` between `state` and `context`, over a field of that name not yet activated.
const REFS = new WeakMap<Component, PropertyDescriptor>();

Object.defineProperties(Component.prototype, {
  state: {
    set(this: Component) {
      const refs = Object.getOwnPropertyDescriptor(this, 'refs');

      if (refs) REFS.set(this, refs);
    },
    get: Component.prototype.get
  },
  context: {
    set: bootstrap
  }
});

/**
 * On the root Component, host own-property keys are trapped so each lands as a
 * plain own property (out of observed state); each adapter assigns its own set.
 * A subclass getter on a public one drops the host's write.
 */
Component.on({
  type(type) {
    const render = Object.getOwnPropertyDescriptor(type.prototype, 'render');

    if (typeof render?.value == 'function')
      Object.defineProperty(type.prototype, 'render', { ...render, configurable: false });

    for (const key of Runtime.ignore) {
      if (type === Component) {
        Object.defineProperty(Component.prototype, key, {
          set(value) {
            Object.defineProperty(this, key, { value, writable: true, configurable: true });
          }
        });
        continue;
      }

      const own = Object.getOwnPropertyDescriptor(type.prototype, key);

      if (own?.get && !own.set && key[0] != '_')
        Object.defineProperty(type.prototype, key, { ...own, set() {} });
    }

    subcomponents(type.prototype);
  },
  setup(self) {
    subcomponents(self);
    return PLACING.get(self)?.placed;
  }
});

/** Whether React's server renderer made `self` - it gives an instance `{ queue, replace }`, a client a fiber. */
function served(self: Component) {
  const internals = (self as { _reactInternals?: object })._reactInternals;

  return !!internals && !('tag' in internals);
}

function bootstrap(this: Component, parent: Context){
  const request = served(this);
  const refs = REFS.get(this);

  if (refs) Object.defineProperty(this, 'refs', { ...refs, enumerable: true });

  const placing = {} as { placed: Promise<void>; place(): void };

  placing.placed = new Promise((resolve) => (placing.place = resolve));

  if (request) {
    // Nothing is placed on a server, and a kept callback would keep the request it was made in.
    Object.assign(placing.placed, { then() {}, catch() {} });

    if (parent === Scope.root) parent = requestRoot();
  }

  PLACING.set(this, placing);

  const context = parent.push(this, () => this.set(null));
  const { get, set } = Object.getOwnPropertyDescriptor(this, 'props')!;
  const writer: Writer = { held: new Set() };

  Object.defineProperties(this, {
    props: {
      get,
      set: Runtime.startTransition
        ? (next) => writing(writer, () => set!.call(this, next))
        : set
    },
    context: {
      get: () => context,
      set() {}
    },
    render: {
      value: render(this, context, writer, request)
    }
  });

  this.set(null, () => {
    settle(writer);
    Object.defineProperty(this, 'props', {
      value: this.props,
      writable: true
    });
  })
}

/**
 * Wrap a content element in its context provider, a Suspense boundary (unless
 * `fallback` is `false`) and, when `catch` is set, the host error boundary.
 */
function createFrame(from: Component, context: Context, children: unknown, hold?: object) {
  const { createElement } = Runtime;

  if(from.fallback !== false)
    children = createElement(
      Runtime.Suspense,
      { fallback: from.fallback, name: String(from) },
      children
    )

  children = createProvider(context, children, hold);

  return from.props.catch || from.catch
    ? createElement(Runtime.ErrorBoundary, { self: from, children })
    : children;
}

/**
 * Ownership host for `<Component/>`: React owns the instance, so its render
 * threads the bootstrap-pushed context through `Runtime.dedupe` (React stacks
 * render attempts) and tears that context down - destroying the instance - on
 * unmount.
 */
function render(from: Component, context: Context, writer: Writer, request: boolean) {
  const { createElement, dedupe } = Runtime;
  const attempt = request ? undefined : dedupe?.(from, context);
  const { is: owner } = from;
  // Read before bootstrap shadows an instance `render` with this host.
  const own = Object.prototype.hasOwnProperty.call(owner, 'render') && owner.render;
  const given = scoped(owner);
  let latest: object;

  const Render = () => rendered(from, own || Object.getPrototypeOf(owner).render, from.props);
  const Component = () => {
    const id = useFactory(() => (latest = {}));
    const hold = request ? useRequest(context) : undefined;

    from = useWatch(owner, () => {
      PLACING.get(owner)!.place();
      attempt?.commit();
    }, () => {
      if (request || latest !== id) return;
      if (attempt) attempt.remove();
      else context.pop();
    });

    if (scoped(owner) !== given) throw new Error(CHANGED);

    Runtime.useEffect(() => settle(writer));

    return createFrame(from, given || context, createElement(Render), hold);
  };

  return () => {
    writer.open = true;
    return createElement(Component);
  };
}

const CHANGED = '<Component for> cannot change to, from or between contexts - key the element by the context to remount it.';

function scoped(owner: Component) {
  const given = owner.constructor === Component && (owner.props as { for?: unknown }).for;
  return given instanceof Scope ? given : undefined;
}

function wrappable(value: unknown): value is Function {
  return typeof value == 'function' && Object.getOwnPropertyDescriptor(value, 'prototype')?.writable !== false;
}

function assign(target: object, key: string, value: unknown) {
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true
  });
}

/** Rewrite each own capitalized function on `target` into a subcomponent; a class renders as itself. */
function subcomponents(target: object) {
  const field = !Object.prototype.hasOwnProperty.call(target, 'constructor');

  for (const key of Object.getOwnPropertyNames(target)) {
    if (!/^[A-Z]/.test(key)) continue;
    const { value } = Object.getOwnPropertyDescriptor(target, key)!;
    if (!wrappable(value)) continue;
    Object.defineProperty(target, key, {
      configurable: true,
      get(this: Component) {
        const owner = this.is;
        let render = unbind(value);
        const Component = (props: unknown) =>
          render.call(useWatch(owner), props);

        subcomponent(Component, owner, key, field ? () => render : undefined);

        Object.defineProperty(owner, key, {
          configurable: true,
          get: () => Component,
          set(fn: unknown) {
            if (!wrappable(fn)) return assign(owner, key, fn);
            render = fn;
            subcomponent(Component, owner, key, () => render);
          }
        });

        return Component;
      },
      set(this: Component, value: unknown) {
        assign(this, key, value);
        subcomponents(this);
      }
    });
  }
}

export { createFrame };
