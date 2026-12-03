/** @jsxImportSource @expressive/jsx */

import { Component, Context, Model, set, unbind } from "@expressive/mvc";
import { Route as Base, Redirect as RouterRedirect, fullPattern, matchPattern } from "@expressive/router";
import { NotFound, Redirect } from "@expressive/rpc";
import { childrenOf, propsOf, typeOf } from "@expressive/jsx/jsx-runtime";
import { replaced } from "@expressive/mvc/hot";
import { hold } from "@expressive/mvc/host";

import { bind, boundOf, filled, pathOf, renamed, valid, values, type Bound, type Level } from "./params";

type CatchUI = (props: { error: Error; retry: () => void }) => Component.Node;

type EntryHook = ((route: Route) => Model.Extends | void | Promise<Model.Extends | void>) & { params?: Bound };

let building: Base | undefined;

const UNMATCHED = Symbol.for("@expressive/dev#unmatched");
const CEDED = Symbol("ceded");

const DEFAULTS = new WeakMap<Route, Model>();
const SNAPSHOT = new WeakMap<Model, Record<string, unknown>>();
const DISPOSE = new WeakMap<Route, () => void>();
const RETIRE = new WeakMap<Route, () => void>();
const TOKENS = new WeakMap<Route, object>();
const OWNED = new WeakMap<Model, () => boolean>();
const WRAPPED = new WeakSet<Route>();
const WARNED = new WeakSet<EntryHook>();
const HOT = "expressive:route-update";
const EXTERNAL = /^([a-z][a-z\d+.-]*:|\/\/)/i;

export const owns = (instance: Model) => OWNED.has(instance);

/** Whether the navigation that built an owned default has moved on - its refusal is no longer shown. */
export const superseded = (instance: Model) => !!OWNED.get(instance)?.();

const methodSource = (type: Model.Extends, key: string) => {
  const { get, value } = Object.getOwnPropertyDescriptor(type.prototype, key) ?? {};
  return unbind(get ?? value)?.toString();
};

/**
 * Router's `Route` with a route module's exports - the generated tree builds one per module.
 *
 * Extend it for a class `Page`; the tree sets `enter`, `Catch` and `fallback`.
 */
export class Route extends Base {
  /** Shown while this route or a page below suspends on a cold load - the folder's `Loading`. Default none. */
  fallback: Component.Node = false;

  /**
   * Internal entry step for generated route defaults.
   *
   * A thrown error reaches `Catch`.
   */
  enter = set<EntryHook | undefined>(undefined, hook => arm(this, hook));

  /** Error UI for this route - `retry` re-renders the content. */
  Catch?: CatchUI = undefined;

  /** Captured params - a folder's on the pages below it too, so its `default` reads them there. */
  get match(): Record<string, string> | undefined {
    const own = super.match;

    if (own || !childrenOf(this.props.children).some(node => Base.is(typeOf(node)))) return own;

    const found = this.router.match(this.path, "*")?.params;

    if (!found) return;

    const { "*": _, ...params } = found;
    const prev = PREFIX.get(this.is);

    if (prev && Object.keys(prev).length === Object.keys(params).length && Object.keys(params).every(key => prev[key] === params[key])) return prev;

    PREFIX.set(this.is, params);
    return params;
  }

  resolve(url: string): string {
    const resolved = super.resolve(url);

    return /^([a-z][a-z\d+.-]*:|[/#?])/i.test(url) ? resolved : filled(this, resolved);
  }

  /**
   * Navigate relative to this Route.
   *
   * A string resolves against its anchor - below a path that left out a default, the default fills in.
   * An object sets this route's own params in place - on a route declaring `Params`, its keys, defaults filled.
   */
  goto(to: string | Record<string, string | number | string[]> = ".", replace = false) {
    const bound = boundOf(this);

    if (typeof to == "string" || !bound) return super.goto(to as Record<string, string>, replace);

    const path = pathOf(this, bound, to);

    if (path) this.router.goto(path, replace);
    else super.goto(renamed(bound, to), replace);
  }
}

/** The params the default a render sees was built with - a render under the last default holds them until the next is placed. */
function shown(route: Base) {
  const made = DEFAULTS.get(route.is as Route);
  const seen = made && (made.constructor as typeof Model).get(false);

  return seen && SNAPSHOT.get(seen.is);
}

function read(level: Level, key: string): unknown {
  const from = building ?? Route.get(false);

  if (!from) throw new Error(`${level.tag}: \`Params\` is read during a render or while the route's default is built - copy it then: \`const { ${key} } = Params\``);

  for (let at: Base | undefined = from; at; at = at.parent) {
    const bound = boundOf(at);
    const found = bound?.level.tag === level.tag && ((from !== building && shown(at)) || values(at, bound));

    if (found) return found[key];
  }

  throw new Error(`${level.tag}: \`Params\` read outside its route - read it in that route or one below it.`);
}

Object.defineProperty(Route, Symbol.for("@expressive/dev#params"), { value: read });

const PREFIX = new WeakMap<Route, Record<string, string>>();

const REFUSED = new Set<Route>();
const DENIED = new WeakSet<Route>();
const WATCHED = new WeakSet<Route>();
const REDIRECTING = new WeakSet<object>();

function arm(route: Route, hook: EntryHook | undefined) {
  bind(route, hook?.params);

  const refused = (error: unknown, token: object) => {
    if (!route.matched || TOKENS.get(route.is) !== token) return;
    try {
      return redirected(route, error);
    } catch (error) {
      remember(route);
      DENIED.add(route.is);
      throw error;
    }
  };

  const built = async (value: Model.Extends | void, token: object): Promise<void> => {
    if (TOKENS.get(route.is) !== token || !route.matched) return;
    if (!Model.is(value)) return;
    const { source, leaf } = hook as EntryHook & { source?: string; leaf?: boolean };
    if (leaf && source && hook && !Component.is(value) && !WARNED.has(hook)) {
      WARNED.add(hook);
      console.warn(`${source}: a Model default without Page renders nothing.`);
    }
    const context = new Context(Context.get(route));
    const snapshot = hook!.params && values(route, hook!.params);
    const Type = value as Model.Type<Model>;
    const outer = building;
    let instance: Model;
    let held: Promise<() => void>;
    building = route;
    try {
      instance = Component.is(Type) ? new Type({}, context) : new Type(context);
      OWNED.set(instance, () => TOKENS.get(route.is) !== token || !route.matched);
      held = hold(instance);
    } finally {
      building = outer;
    }
    if (snapshot) SNAPSHOT.set(instance, snapshot);
    let start: () => void;
    try {
      start = await held;
    } catch (error) {
      instance.set(null);
      context.pop();
      throw error;
    }
    if (TOKENS.get(route.is) !== token || !route.matched) {
      instance.set(null);
      context.pop();
      return;
    }
    (route.router.navigating ? RETIRE : DISPOSE).get(route.is)?.();
    if (typeof window !== "undefined") start();
    DEFAULTS.set(route.is, instance);
    const originalNew = methodSource(value, "new");
    const keys = JSON.stringify(hook!.params?.level.keys);
    let retired = false;
    let disposed = false;
    const detach = () => {
      unreplace();
      if (typeof window !== "undefined") window.removeEventListener(HOT, onHot);
    };
    const retire = () => {
      detach();
      route.router.set("navigating", () => {
        dispose();
        return null;
      });
    };
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      detach();
      unwatch();
      unready();
      unregister();
      if (DISPOSE.get(route.is) === dispose) {
        DEFAULTS.delete(route.is);
        DISPOSE.delete(route.is);
        RETIRE.delete(route.is);
      }
      settle(route, instance, () => {
        instance.set(null);
        context.pop();
      });
    };
    const onHot = (event: Event) => {
      const source = (route.enter as EntryHook & { source?: string } | undefined)?.source;
      const paths = (event as CustomEvent<string[]>).detail;
      if (!source || !paths?.includes("/" + source)) return;
      if (!retired && !instance.get(null) && methodSource(value, "new") === originalNew && JSON.stringify(hook!.params?.level.keys) === keys) {
        const current = (route.enter as EntryHook & { current?: EntryHook } | undefined)?.current;
        const next = current?.(route);
        if (next instanceof Promise) void next.then(type => { if (Model.is(type) && type !== value) { dispose(); arm(route, route.enter); } }).catch(() => {});
        else if (Model.is(next) && next !== value) { dispose(); arm(route, route.enter); }
        return;
      }
      dispose();
      arm(route, route.enter);
    };
    const leave = () => {
      if (route.matched || route.router.navigating) return;
      dispose();
      return null;
    };
    const unwatch = route.router.set("path", leave);
    const unready = route.router.set("navigating", leave);
    const unreplace = replaced(({ prev }) => {
      if (instance instanceof prev) retired = true;
    });
    if (typeof window !== "undefined") window.addEventListener(HOT, onHot);
    const unregister = route.set(null, dispose);
    DISPOSE.set(route.is, dispose);
    RETIRE.set(route.is, retire);
  };

  if (hook && !WRAPPED.has(route.is)) {
    const original = route.as;
    const { leaf } = hook as EntryHook & { leaf?: boolean };
    WRAPPED.add(route.is);
    route.as = function DefaultContent(props: { children?: Component.Node }) {
      const Original = original;
      const instance = DEFAULTS.get(route.is);
      const page = leaf && instance instanceof Component ? instance : props.children;
      return within(SLOTS, route, Original ? <Original>{page}</Original> : page, instance, Context.get());
    } as typeof route.as;
  }

  route.redirect = hook && (() => {
    if (hook.params && !valid(route, hook.params)) throw Object.assign(new NotFound(), { [UNMATCHED]: true, [CEDED]: route.is });
    if (hook.params) values(route, hook.params);

    const token = {};
    TOKENS.set(route.is, token);
    DENIED.delete(route.is);
    try {
      const verdict = hook(route);

      return verdict instanceof Promise
        ? verdict.then(next => built(next, token)).catch(error => refused(error, token))
        : Model.is(verdict) ? built(verdict, token).catch(error => refused(error, token)) : undefined;
    } catch (error) {
      return refused(error, token);
    }
  });
}

interface Slot {
  context: Context;
  shown: boolean;
  current?: Model;
  release?: () => void;
  after: Map<Model, () => void>;
}

const SLOTS = new WeakMap<Route, Slot>();
const CAUGHT = new WeakMap<Route, Slot>();

function mirror(into: Context, model: Model, explicit: boolean): () => void {
  const done = new Set<() => void>([into.add(model, explicit)]);

  done.add(model.get(Model, (child: Model) => {
    if (Context.get(child) !== Context.get(model)) return;
    const off = mirror(into, child, false);
    const stop = child.set(null, () => {
      done.delete(off);
      done.delete(stop);
      off();
    });
    done.add(off);
    done.add(stop);
  }, true));

  return () => done.forEach(off => off());
}

function slotOf(slots: WeakMap<Route, Slot>, route: Route, parent: Context): Slot {
  let slot = slots.get(route.is);

  if (!slot) {
    const made: Slot = { context: new Context(parent), shown: false, after: new Map() };
    slots.set(route.is, slot = made);
    route.set(null, () => {
      swap(made);
      made.context.pop();
    });
  } else if (slot.context.parent !== parent) {
    swap(slot);
    slot.context.pop();
    slot.context = new Context(parent);
  }

  return slot;
}

function swap(slot: Slot, next?: Model) {
  const prev = slot.current;

  if (prev === next) return;

  slot.release?.();
  slot.current = next;
  slot.release = next && mirror(slot.context, next, true);

  if (!prev) return;

  const finish = slot.after.get(prev);
  slot.after.delete(prev);
  finish?.();
}

function settle(route: Route, instance: Model, finish: () => void) {
  const held = [SLOTS.get(route.is), CAUGHT.get(route.is)].filter(slot => slot?.current === instance) as Slot[];
  let left = held.length;

  if (!left) return finish();

  const done = () => void (--left || finish());

  for (const slot of held) {
    slot.after.set(instance, done);
    if (!slot.shown) swap(slot);
  }
}

class Shown extends Component {
  slot = undefined as unknown as Slot;

  protected new() {
    const { slot } = this;
    slot.shown = true;
    return () => {
      slot.shown = false;
      swap(slot);
    };
  }
}

function within(slots: WeakMap<Route, Slot>, route: Route, content: Component.Node, instance: Model | undefined, parent: Context) {
  if (!instance) return content;

  const slot = slotOf(slots, route, parent);

  swap(slot, instance);

  return <Component key={slot.context.id} for={slot.context}><Shown slot={slot} />{content}</Component>;
}

function remember(route: Route) {
  REFUSED.add(route);
  if (!WATCHED.has(route)) {
    WATCHED.add(route);
    route.set(null, () => void REFUSED.delete(route));
  }
}

export function report(route: Route, error: Error) {
  remember(route);
  route.redirect = () => { throw error; };
}

function redirected(route: Route, error: unknown): string {
  const { status, location } = Object(error) as { status?: unknown; location?: unknown };

  if (typeof status == "number" && status >= 300 && status < 400 && typeof location == "string" && location && !EXTERNAL.test(location) && (typeof window == "undefined" || routed(route, new URL(route.resolve(location), window.location.href).pathname))) return location;

  throw error;
}

const { catch: redirect } = Base.prototype;

Object.defineProperty(Route.prototype, "catch", {
  get(this: Route) {
    const Boundary = this.Catch;

    const caught = (error: Error) => {
      if (typeof window === "undefined") return Promise.reject(error);
      if (!Boundary) return Promise.reject(error);
      return new Promise<void>(resolve => {
        const initial = this.fallback;
        const path = this.router.path;
        let done = false;
        let unwatch: () => boolean;
        const retry = () => {
          if (done) return;
          done = true;
          unwatch();
          window.removeEventListener(HOT, retry);
          REFUSED.forEach(route => arm(route, route.enter));
          REFUSED.clear();
          this.fallback = initial;
          resolve();
        };

        const shown = <Boundary error={error} retry={retry} />;
        this.fallback = DENIED.has(this.is) ? shown : within(CAUGHT, this, shown, DEFAULTS.get(this.is), Context.get(this));
        unwatch = this.router.set("path", () => {
          if (this.router.path !== path) retry();
        });
        window.addEventListener(HOT, retry);
        this.set(null, () => { unwatch(); window.removeEventListener(HOT, retry); });
      });
    };

    return (error: Error) => {
      if ((error as { [CEDED]?: Route })[CEDED] === this.is) return Promise.reject(error);
      if (error instanceof RouterRedirect || (error instanceof Redirect && error.location)) {
        const router = this.router.is;
        if (REDIRECTING.has(router)) return caught(error);
        const to = error instanceof RouterRedirect ? error.to : error.location;
        if (typeof window === "undefined")
          return EXTERNAL.test(to) ? Promise.reject(error) : redirect.call(this, error instanceof RouterRedirect ? error : new RouterRedirect(to));
        let url: URL;
        try {
          url = new URL(this.resolve(to), window.location.href);
        } catch {
          return caught(error);
        }
        if (!/^https?:$/.test(url.protocol)) return caught(error);
        if (url.origin !== window.location.origin || !routed(this, url.pathname)) {
          window.location.assign(url.href);
          return new Promise<void>(() => {});
        }
        REDIRECTING.add(router);
        const moved = error instanceof RouterRedirect ? error : new RouterRedirect(error.location);
        return redirect.call(this, moved).finally(() => REDIRECTING.delete(router));
      }
      return caught(error);
    };
  }
});

function routed(route: Route, path: string): boolean {
  let root: Base = route;
  while (root.parent) root = root.parent;
  const visit = (children: unknown, base: string): boolean => childrenOf(children).some(node => {
    const props = propsOf(node);
    const Type = typeOf(node);
    if (!Base.is(Type)) return visit(props.children, base);
    if (props.none) return false;
    const pattern = fullPattern(base, String(props.to ?? ""));
    const page = !!props.as || !!(props.enter as { leaf?: boolean } | undefined)?.leaf;
    return (page && !props.children && !!matchPattern(pattern, path)) || visit(props.children, pattern);
  });
  return visit(root.props.children, "");
}
