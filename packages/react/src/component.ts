import { Component, Context as Scope, unbind } from '@expressive/mvc';
import { placement } from '@expressive/mvc/host';
import { createProvider, type Context } from './context';
import { elementType } from './element';
import { Runtime, useWatch } from './runtime';

declare module '@expressive/mvc' {
  interface Component {
    /** @deprecated Only to satisfy host JSX. Use `this.get(Model)` instead. */
    readonly context: Context;
    /** @deprecated Only to satisfy host JSX. Use `this.get()` instead. */
    readonly state: {};
    /** @deprecated Only to satisfy host JSX. Use `this.set({})` instead. */
    setState: (state: any, callback?: () => void) => void;
    /** @deprecated Only to satisfy host JSX. Use `this.set(key)` instead. */
    forceUpdate: (callback?: () => void) => void;
  }
}

// Host-agnostic seams: `state` is a read-only values bag; `context`'s setter
// pushes a child context, registers the instance for teardown, and installs its
// per-instance render host. Host-specific descriptors stay in each adapter.
const PLACING = new WeakMap<Component, { placed: Promise<void>; place(): void }>();
const NESTED = new WeakMap<Component, Function>();

Object.defineProperties(Component.prototype, {
  state: {
    set() {},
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
            Object.defineProperty(this, key, { value, writable: true });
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

function bootstrap(this: Component, parent: Context){
  const placing = {} as { placed: Promise<void>; place(): void };

  placing.placed = new Promise((resolve) => (placing.place = resolve));
  PLACING.set(this, placing);

  const context = parent.push(this, () => this.set(null));

  Object.defineProperties(this, {
    context: {
      get: () => context,
      set() {}
    },
    render: {
      value: render(this, context)
    }
  });

  this.set(null, () => {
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
function createFrame(from: Component, context: Context, children: unknown) {
  const { createElement } = Runtime;
  const placed = placement(from);

  if(!placed && from.fallback !== false)
    children = createElement(
      Runtime.Suspense,
      { fallback: from.fallback, name: String(from) },
      children
    )

  children = createProvider(context, children);

  return !placed && (from.props.catch || from.catch)
    ? createElement(Runtime.ErrorBoundary, { self: from, children })
    : children;
}

/**
 * Ownership host for `<Component/>`: React owns the instance, so its render
 * threads the bootstrap-pushed context through `Runtime.dedupe` (React stacks
 * render attempts) and tears that context down - destroying the instance - on
 * unmount.
 */
function render(from: Component, context: Context) {
  const { createElement, dedupe } = Runtime;
  const attempt = dedupe?.(from, context);
  const { is: owner } = from;
  // Read before bootstrap shadows an instance `render` with this host.
  const own = Object.prototype.hasOwnProperty.call(owner, 'render') && owner.render;
  const given = scoped(owner);
  const teardown = () => {
    attempt?.remove();
    context.pop();
  };

  let nested: Component | undefined;
  let children: unknown;
  let element: unknown;
  const Render = () => {
    const output = (own || Object.getPrototypeOf(owner).render).call(from, from.props);

    if (!(output instanceof Component)) return output;
    const provided = output as Component;
    let Nested = NESTED.get(provided);
    if (!Nested) NESTED.set(provided, Nested = elementType(provided));

    const next = placement(provided)?.children;
    if (nested !== provided || children !== next) {
      nested = provided;
      children = next;
      element = createElement(Nested);
    }

    return element;
  };
  const HostComponent = () => {
    from = useWatch(from, () => {
      PLACING.get(owner)!.place();
      attempt?.commit();
    }, teardown);

    if (scoped(owner) !== given) throw new Error(CHANGED);

    return createFrame(from, given || context, createElement(Render));
  };

  return () => createElement(HostComponent);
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

        Object.defineProperty(owner, key, {
          configurable: true,
          get: () => Component,
          set(fn: unknown) {
            if (wrappable(fn)) render = fn;
            else assign(owner, key, fn);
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
