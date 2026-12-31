/** @jsxImportSource @expressive/jsx */

import { Component, Model, get, unbind } from "@expressive/mvc";
import { Route, Redirect as RouterRedirect, fullPattern, matchPattern } from "@expressive/url";
import { NotFound, Redirect } from "@expressive/rpc";
import { afterPass } from "@expressive/jsx";
import { Fragment, childrenOf, isElement, jsx, propsOf, typeOf } from "@expressive/jsx/jsx-runtime";

import { bind, boundOf, filled, pathOf, valid, values, type Bound } from "./params";

type Module = { default?: unknown };

type Source = Module | (() => Promise<Module>);

const UNMATCHED = Symbol.for("@expressive/dev#unmatched");
const ACCEPTS = Symbol.for("@expressive/dev#accepts");
const LIVE = Symbol.for("@expressive/dev#live");
const EXTERNAL = /^([a-z][a-z\d+.-]*:|\/\/)/i;

const HOSTS = new WeakMap<Route, Route>();
/** Props of the elements generated for files, and of the page instances they load. */
const FILED = new WeakSet<object>();
const filed = (route: Route) => FILED.has(route.props as object);
const FILES = new WeakMap<Route, { file: string; names: string[] }>();
const PREFIX = new WeakMap<Route, Record<string, string>>();
const REPORTED = new WeakMap<Route, Route["redirect"]>();
const REDIRECTING = new WeakSet<object>();
const BUILT = new WeakMap<Model, string | undefined>();
type Load = { route: Route; built: number };

const LOADS = new Set<Load>();

const CURRENT = new WeakMap<object, Route>();
const WARNED = new WeakMap<Function, Set<string>>();
const OWN = new WeakSet<object>();
const RESET = new WeakSet<Route>();
const LOADERS = new WeakSet<Function>();
const MOUNTED = new Set<Route>();
const UNFRAMED = new WeakSet<Function>();
const IDLE = new WeakSet<Function>();
const REBUILD = new WeakMap<Route, () => void>();
/** Stands in for the content of a route with none below, so its router frames what it shows. */
const EMPTY = <></>;
/** Which hooks an instance was given, by whether its class declared each. */
const HOOKS = new WeakMap<Route, Map<string, boolean>>();
const FRAMES = new WeakMap<Route, { type: Function; name: string; read: () => boolean }>();

const DEV = !!(import.meta as { env?: { DEV?: boolean } }).env?.DEV;
const UPDATES = new Set<(files?: string[]) => void>();

/** Whether pages render for output, not to stay on screen - no window, and no host saying its app is live without one. */
export function rendering() {
  return typeof window == "undefined" && !(LIVE in globalThis);
}

/** Tell mounted routes which files a hot update replaced. */
export const updated = (files?: string[]) => [...UPDATES].forEach(update => update(files));

const relative = (url: string) => !/^([a-z][a-z\d+.-]*:|[/#?])/i.test(url);

let enabled = false;

/** Start extending file routes, as generated code begins - an import alone changes nothing. A second call does nothing. */
function enable() {
  if (enabled) return;

  enabled = true;
  Route.on(extend);
  Object.defineProperty(Route.prototype, "reset", { configurable: true, writable: true, value: function (this: Route) { REBUILD.get(this.is)?.(); } });
}

/** Mark an element as a file route's. */
function own<T>(node: T): T {
  const props = propsOf(node) as { is?: (route: Route) => void };

  FILED.add(props);
  props.is ??= folder;
  return node;
}

/** Mark a generated tree as file routes. */
export function files<T>(tree: T): T {
  enable();

  (function mark(nodes: unknown) {
    for (const node of childrenOf(nodes)) mark(propsOf(own(node)).children);
  })(tree);

  return tree;
}

/** A url a route resolved, with the default a bare path left out. */
export const resolved = (route: Route, url: string, to: string) => relative(url) ? filled(route, to) : to;

/** Give a route the params of its folder where its own path doesn't match - once mvc has put its computed `match` on the instance, which would replace this. */
function folder(route: Route) {
  const { get } = Object.getOwnPropertyDescriptor(route.is, "match")!;

  Object.defineProperty(route.is, "match", { configurable: true, enumerable: true, get(this: Route) { return get!.call(this) || prefix(this); } });
}

/** Params of a folder's path, on the pages below it too. */
function prefix(route: Route) {
  if (!childrenOf(route.props.children).some(node => Route.is(typeOf(node)))) return;

  const found = route.router.match(route.path, "*")?.params;

  if (!found) return;

  const { "*": _, ...params } = found;
  const prev = PREFIX.get(route.is);

  if (prev && Object.keys(prev).length === Object.keys(params).length && Object.keys(params).every(key => prev[key] === params[key])) return prev;

  PREFIX.set(route.is, params);
  return params;
}

/** The name `pages` has a route below by - none for an index or a 404 claim. */
const listing = (node: unknown) => {
  const { to, none } = propsOf(node);
  const { key } = node as { key?: unknown };

  return none || to === undefined ? undefined : String(key ?? to);
};

const declaredChildren = (route: Route) => (route as unknown as { children: Component.Node }).children;

/** The routes below a route, but for any its `pages` leaves out - which its page loader drops only on its next render. */
function childrenOfRoute(route: Route): Component.Node {
  const { pages } = route;
  const children = declaredChildren(route);
  const nodes = pages ? childrenOf(children) : [];
  const kept = nodes.filter(node => listing(node) === undefined || pages!.includes(listing(node)!));

  return kept.length < nodes.length ? kept : children;
}

/** The routes `pages` lists, in its order - params after the rest, as they match last. */
function listed(route: Route, pages: string[], children: Component.Node): Component.Node {
  const nodes = childrenOf(children);
  const unknown = pages.find(name => !nodes.some(node => listing(node) === name));

  if (unknown !== undefined) throw new Error(`${route.constructor.name}: pages has "${unknown}", which wasn't among them at generation - it reads the initial value, so list every page there.`);

  const param = (node: unknown) => /^[:*]/.test(String(propsOf(node).to));
  const named = pages.flatMap(name => nodes.filter(node => listing(node) === name));
  const next = [
    ...nodes.filter(node => listing(node) === undefined && !propsOf(node).none),
    ...named.filter(node => !param(node)),
    ...named.filter(param),
    ...nodes.filter(node => propsOf(node).none),
  ];

  return next.length === nodes.length && next.every((node, i) => node === nodes[i]) ? children : next;
}

/** A method as the route's class declares it below `Route` now - a hot update's edit included. */
function declared(route: Route, key: string): Function | undefined {
  return found(Object.getPrototypeOf(route.is), key);
}

function found(type: object, key: string): Function | undefined {
  for (let proto = type; proto !== Route.prototype; proto = Object.getPrototypeOf(proto))
    if (Object.prototype.hasOwnProperty.call(proto, key)) return method(proto, key);
}

const FILE_ONLY = ["Frame", "Index", "Default", "Fallback", "Catch"] as const;

/** Say once per class that it uses what only a file route has. */
function idle(route: Route) {
  const type = route.constructor;
  const used: string[] = FILE_ONLY.filter(key => declared(route, key) || key in route.props);

  if (route.pages || (route.props as { pages?: unknown }).pages) used.push("pages");
  if (!used.length || IDLE.has(type)) return;

  IDLE.add(type);
  console.warn(`${type.name}: ${used.join(", ")} on a Route rendered in code - nothing shows there, only on the Route a file exports. Use render(), with <Route as={X} /> for an index and <Route none as={X} /> for the rest.`);
}

/** What a file route shows - its hooks around the routes below, unless its class renders itself. Unmatched, it mounts none of them, as a scope the router sees through would. */
function compose(route: Route, frame: () => Component.Node): Component.Node {
  const { Frame, Index, Fallback, matched } = route;
  const hooked = (Frame || Index || Fallback) && !declared(route, "render");
  const children = matched ? childrenOfRoute(route) : null;
  const given = matched && hooked ? children || EMPTY : children;
  const out = frame.call(given === declaredChildren(route) ? route : Object.create(route, { children: { value: given } }));

  if (!hooked || !isElement(out)) return out;

  let content: Component.Node = Index && <Index />;

  if (children && Index) content = <>{children}{own(<Route as={Index} />)}</>;
  else if (children) content = children;

  if (Fallback) content = <Component fallback={<Fallback />}>{content}</Component>;
  if (Frame) content = <Frame>{content}</Frame>;

  return jsx(typeOf(out), { ...propsOf(out), children: content });
}

/** Put a route's hooks on it as its class declares them now - a hot update can add or remove one. */
function hook(self: Route) {
  if (self.constructor === Route) return;

  const hooks = self as unknown as Record<string, Function>;
  const known = HOOKS.get(self) ?? new Map<string, boolean>();

  HOOKS.set(self, known);

  for (const key of ["Frame", "Index", "Default"] as const) {
    const present = !!declared(self, key);

    if (known.get(key) === present) continue;

    if (known.has(key)) delete hooks[key];

    known.set(key, present);

    if (present)
      hooks[key] = function (this: Route, props: { children?: Component.Node }) {
        const own = declared(self, key);

        if (!own) return null;

        const frames = DEV && !rendering() && key == "Frame" && !declared(self, "render");
        let read = false;
        const given = frames ? { ...props, get children() { return (read = true), props.children; } } : props;
        const content = place(self, own.call(this, given), key);

        if (frames) afterPass(() => framing(self, self.constructor, `${self.constructor.name}: Frame`, () => read));

        return content;
      };
    else if (key == "Default") Object.defineProperty(self, key, { configurable: true, writable: true, value: () => { throw new NotFound(); } });
  }
}

/** Extend one instance as its class can't. */
function extend(self: Route) {
  if (!filed(self)) return void (DEV && !rendering() && idle(self));

  const put = (key: string, value: unknown) => Object.defineProperty(self, key, { configurable: true, writable: true, value });
  const { Fallback, render: frame } = self;

  put("render", function (this: Route) {
    if (DEV && !rendering()) hook(self);

    return place(this, compose(this, frame), "render");
  });
  put("catch", guarded);
  put("go", (to: unknown, replace?: boolean) => {
    const at = HOSTS.get(self) ?? self;
    const bound = to && typeof to == "object" ? boundOf(at) : undefined;

    (declared(self, "go") ?? method(Route.prototype, "go"))!.call(self, bound ? pathOf(at, bound, to as Record<string, unknown>) : to, replace);
  });

  REBUILD.set(self, () => {
    RESET.add(self);
    self.set(null);
  });

  hook(self);

  self.pages ??= undefined;
  if (self.fallback === null) self.fallback = false;
  if (Fallback && self.fallback === false) self.fallback = <Fallback />;

  if (!DEV || rendering()) return;

  MOUNTED.add(self);

  return () => void MOUNTED.delete(self);
}

/** What handles an error on a route: the `catch()` its class declares, else its `Default` for a `NotFound` it overrides, else its `Catch` for any other. */
function handler(route: Route, error?: unknown): Function | undefined {
  if (!filed(route)) return;

  const own = declared(route, "catch");

  if (own) return own;
  if (error instanceof NotFound) return declared(route, "Default") && lost;
  if (route.Catch) return shown;
}

/** Show a route's `Catch` for an error until the path changes or it resets. */
function shown(this: Route, error: Error) {
  const Catch = this.Catch!;

  return new Promise<void>(() => void (this.fallback = <Catch error={error} />));
}

/** Show a route's `Default` inside its `Frame` until the path changes - given the path below it that nothing matched. */
function lost(this: Route) {
  const { Frame } = this;
  const Default = this.Default!;
  const content = <Default path={this.router.match(this.path, "*")!.params["*"]} />;
  const outlet = own(<Route to="*" as={() => content} />);

  OWN.add(outlet as object);

  return new Promise<void>(() => void (this.fallback = Frame ? <Frame>{outlet}</Frame> : content));
}

/** Say once per class and place what a `<Route to>` there does wrong - a code route outside `render()`, or a placement in `Index` or `Default`. */
function warn(route: Route, where: string, to: string, placed?: boolean) {
  const type = route.constructor;
  const seen = WARNED.get(type) ?? new Set<string>();
  const key = `${where}${placed ? " placed" : ""}`;

  if (seen.has(key) || !(import.meta as { env?: { DEV?: boolean } }).env?.DEV) return;

  seen.add(key);
  WARNED.set(type, seen);
  console.warn(
    placed
      ? `${type.name}: <Route to="${to}" /> in ${where} places nothing - ${where == "Index" ? "Index shows only on its Route's own path" : "Default shows only where no route below matches"}. Place it in Frame or render().`
      : `${type.name}: <Route to="${to}"> in ${where} is a code route - routes in code belong to an overridden render(). Make it a file route, or place one with <Route to="${to}" />.`,
  );
}

/** The generated file route below `children` that `path` reaches - none at the level's own path, or where nothing below serves it. */
function reached(children: unknown, base: string, path: string): unknown {
  for (const node of childrenOf(children)) {
    const { as, to, children: inner } = propsOf(node);
    const found = LOADERS.has(as as Function) ? serves([node], base, path) && node : inner && reached(inner, fullPattern(base, to as string), path);

    if (found) return found;
  }
}

/** After a frame returns and on each navigation from then on, check that it read or mounted the file route the path reaches below `at`. */
function framing(at: Route, type: Function, name: string, read: () => boolean) {
  if (!FRAMES.has(at.is)) {
    const unwatch = at.router.set("path", () => unframed(at));

    at.set(null, () => void unwatch());
  }

  FRAMES.set(at.is, { type, name, read });
  unframed(at);
}

/** Say once per frame that it ignored its `children` while a file route the path reaches below `at` went unmounted. */
function unframed(at: Route) {
  const { type, name, read } = FRAMES.get(at.is)!;

  if (UNFRAMED.has(type) || read()) return;

  const path = at.router.path;
  const node = reached(at.props.children, at.path, path);

  if (!node || [...MOUNTED].some(route => route.as === propsOf(node).as)) return;

  UNFRAMED.add(type);
  console.warn(`${name} rendered without its children - ${path} matched below and isn't shown. Render children, or place the route with <Route to="${nameOf(node)}" />.`);
}

const nameOf = (node: unknown) => String(propsOf(node).to ?? "").split("/")[0];

/** A `<Route to>` routing code - with `as` or content. */
const coded = (node: unknown) => {
  const props = propsOf(node);

  return Route.is(typeOf(node)) && typeof props.to == "string" && (!!props.as || props.children !== undefined);
};

/** A `<Route to="name" />` placing a file route - no `as`, no content. */
const placement = (node: unknown) => {
  const props = propsOf(node);

  return Route.is(typeOf(node)) && typeof props.to == "string" && !props.as && !props.none && !props.redirect && props.children === undefined;
};

/**
 * A route class's content with its placements filled: each `<Route to="name" />` becomes a pathless route holding
 * the file route `name`, which leaves the file routes placed elsewhere. Placements are read from the JSX the route returns -
 * through elements and pathless routes, not into a component's own render or a route with a path.
 * In development, code routes there warn - but in `render()`, which routes by hand.
 */
function place(route: Route, tree: Component.Node, where: string): Component.Node {
  const { file, names } = FILES.get(route.is) ?? {};

  if (!file) return tree;

  const files = childrenOf(childrenOfRoute(route));
  const named = new Map<string, Component.Node[]>();
  const placed = new Set<string>();

  for (const node of files) {
    const name = nameOf(node);

    if (name && name != "*") named.set(name, [...(named.get(name) ?? []), node]);
  }

  const find = (nodes: unknown) =>
    childrenOf(nodes).forEach(node => {
      if (!isElement(node)) return;

      const props = propsOf(node);

      if (placement(node)) {
        const name = props.to as string;

        if (!names!.includes(name))
          throw new Error(`${file}: <Route to="${name}" /> places no file route - ${names!.length ? `its file routes are ${names!.join(", ")}` : "it has none"}.`);

        if (where == "Index" || where == "Default") warn(route, where, name, true);
        else placed.add(name);
      } else if (coded(node) && !files.includes(node) && !OWN.has(node as object)) {
        if (where != "render") warn(route, where, props.to as string);
      } else if (!Route.is(typeOf(node)) || !props.to) find(props.children);
    });

  find(tree);

  if (!placed.size) return tree;

  const claims: Component.Node[] = [];

  const fill = (node: Component.Node): Component.Node => {
    if (files.includes(node) && propsOf(node).none) return void claims.push(node), null;
    if (files.includes(node)) return placed.has(nameOf(node)) ? null : node;
    if (!isElement(node)) return node;

    const props = propsOf(node);

    const key = (node as { key?: unknown }).key;

    if (placement(node)) return named.has(props.to as string) ? own(jsx(Route, { label: props.label, meta: props.meta, children: named.get(props.to as string) }, key)) : null;
    if ((Route.is(typeOf(node)) && props.to) || props.children === undefined) return node;

    const after = inside(props.children, fill);

    if (after === props.children) return node;

    const filled = jsx(typeOf(node), { ...props, children: after }, key);

    if (Route.is(typeOf(node))) own(filled);

    return Route.is(typeOf(node)) && props.as ? own(jsx(Route, { children: filled }, key)) : filled;
  };

  const content = fill(tree);

  return claims.length ? beside(content, claims) : content;
}

/** Children with `fill` applied to each, the empty ones kept - a node's place among them is what it is known by. The same children where it changes none. */
function inside(children: unknown, fill: (node: Component.Node) => Component.Node): Component.Node {
  if (!Array.isArray(children)) return fill(children as Component.Node);

  const after = children.map(child => inside(child, fill));

  return after.some((child, i) => child !== children[i]) ? after : children;
}

/** Put routes after what a route returned - in the `<body>` of a document, which nothing may follow. */
function beside(content: Component.Node, claims: Component.Node[]): Component.Node {
  const type = isElement(content) && typeOf(content);
  const props = propsOf(content);
  const children = props.children as Component.Node;

  if (type == "body") return jsx("body", { ...props, children: [children, claims] });
  if (type == "html" && childrenOf(children).some(isBody)) return jsx("html", { ...props, children: inside(children, child => isBody(child) ? beside(child, claims) : child) });

  return jsx(Fragment, { children: [content, ...claims] });
}

const isBody = (node: unknown) => isElement(node) && typeOf(node) == "body";

/** The generated route that built a route class - none for other models. */
export const hostOf = (model: Model) => HOSTS.get(model as Route);

/** Whether a route handles an error itself - by its `catch()`, `Default` or `Catch`. */
export const catches = (route: Route, error?: unknown) => !!handler(route, error);

/** Hand a `NotFound` reported outside render to a route's `catch()` - its next render throws it. */
export function report(route: Route, error: Error) {
  if (!REPORTED.has(route)) REPORTED.set(route, route.redirect);
  route.redirect = () => {
    throw error;
  };
}

const follow = (route: Route, error: Error): Promise<void> => method(Route.prototype, "catch")!.call(route, error);

function guarded(this: Route, error: Error): Promise<void> {
  if (!(error instanceof RouterRedirect || (error instanceof Redirect && error.location))) return caught(this, error);

  const router = this.router.is;

  if (REDIRECTING.has(router)) return caught(this, error);

  const to = error instanceof RouterRedirect ? error.to : error.location;

  if (typeof window === "undefined")
    return EXTERNAL.test(to) ? Promise.reject(error) : follow(this, error instanceof RouterRedirect ? error : new RouterRedirect(to));

  let url: URL;

  try {
    url = new URL(this.resolve(to), window.location.href);
  } catch {
    return caught(this, error);
  }

  if (!/^https?:$/.test(url.protocol)) return caught(this, error);

  if (url.origin !== window.location.origin || !routed(this, url.pathname)) {
    window.location.assign(url.href);
    return new Promise<void>(() => {});
  }

  REDIRECTING.add(router);

  return follow(this, error instanceof RouterRedirect ? error : new RouterRedirect(to)).finally(() => setTimeout(() => REDIRECTING.delete(router)));
}

/** Run a route's own `catch()` - its `fallback` shows until what it returns settles, the path changes or, but for `Default`, a hot update lands. */
function caught(route: Route, error: Error): Promise<void> {
  const own = handler(route, error);

  if (!route.matched) return Promise.resolve();
  if (!own || rendering()) return Promise.reject(error);

  return new Promise<void>((resolve, reject) => {
    const initial = route.fallback;
    const among = new Set(LOADS);
    let done = false;

    const end = (failed?: { error: unknown }, moved = false) => {
      if (done) return;
      done = true;
      unwatch();
      UPDATES.delete(retry);
      route.fallback = initial;

      if (REPORTED.has(route)) {
        route.redirect = REPORTED.get(route);
        REPORTED.delete(route);
      }

      if (failed) return reject(failed.error);

      rebuild(route, among, !moved);
      resolve();
    };

    const retry = () => end();
    const unwatch = route.router.set("path", () => end(undefined, true));

    if (own !== lost) UPDATES.add(retry);
    route.set(null, () => {
      unwatch();
      UPDATES.delete(retry);
    });

    let result: unknown;

    try {
      result = own.call(route, error, route);
    } catch (thrown) {
      return end({ error: thrown });
    }

    if (result instanceof Promise) result.then(retry, thrown => end({ error: thrown }));
  });
}

/**
 * Build again what a caught error showed, of the loads mounted when it was caught that still match: the outermost below the route,
 * or with `own` the route's own load, which remounts those below it - so nothing a navigation mounted since is built twice.
 */
function rebuild(route: Route, among: Set<Load>, own: boolean) {
  const host = HOSTS.get(route.is);
  const catcher = (at: Route) => at.is === route.is || at.is === host;
  const held = new Set([...among].map(load => load.route.is));

  for (const load of among) {
    if (!LOADS.has(load) || !load.route.matched) continue;
    if (catcher(load.route)) {
      if (own) load.built++;
      continue;
    }

    for (let at = load.route.parent; at; at = at.parent) {
      if (catcher(at)) {
        if (!own || !held.has(at.is)) load.built++;
        break;
      }

      if (held.has(at.is)) break;
    }
  }
}

/** Whether the file routes serve `path` - a page, a rest param or a `Default` below its Route. */
function routed(route: Route, path: string): boolean {
  let root: Route = route;
  while (root.parent) root = root.parent;
  return serves(root.props.children, "", path);
}

/** Whether generated routes in `children`, below `base`, serve `path`. */
function serves(children: unknown, base: string, path: string): boolean {
  return childrenOf(children).some(node => {
    const props = propsOf(node);
    if ((props.as as Record<symbol, unknown> | undefined)?.[UNMATCHED]) return false;
    const pattern = fullPattern(base, String(props.to ?? ""));
    return (!props.children && !!matchPattern(props.none ? `${pattern}/*` : pattern, path)) || serves(props.children, pattern, path);
  });
}

/** A method as declared on a prototype, through the binding mvc wraps it in. */
const method = (proto: object, key: string): Function | undefined => {
  const { get, value } = Object.getOwnPropertyDescriptor(proto, key) ?? {};
  return unbind(get ?? value);
};

const methodSource = (type: Function, key: string) => method(type.prototype, key)?.toString();

/** A route module's `default` as it renders - a route class, a Component class or a function component. */
function checked(value: unknown, file: string): Function {
  if (typeof value != "function") throw new Error(`${file} resolved no component.`);
  if (/^class\b/.test(Function.prototype.toString.call(value)) && !(value.prototype instanceof Component))
    throw new Error(`${file}: the default export ${value.name} is a class but extends neither a Route nor Component from @expressive/mvc.`);

  return value;
}

/**
 * A route module as the generated tree renders it, loaded on first render unless given:
 * a route class built with the params its route matched, or a function given the content below.
 */
export function load(source: Source | undefined, file: string, used?: Set<string>, bound?: Bound, rest = false, names: string[] = []) {
  enable();

  let loaded: Function | undefined;
  let failed: { error: unknown } | undefined;
  let pending: Promise<void> | undefined;

  const accept = (module: Module) => void (loaded = checked(module.default, file));
  const lazy = typeof source == "function";
  const fetch = () =>
    (pending ??= (source as () => Promise<Module>)()
      .then(accept)
      .catch(error => void (failed = { error }))
      .finally(() => (pending = undefined)));

  if (!lazy && source)
    try {
      accept(source);
    } catch (error) {
      failed = { error };
    }

  const Load = class Load extends Component {
    fallback = false;
    route = get(Route);
    built = 0;
    /** What the page built lists - none until it differs from the generated order. */
    pages?: string[] = undefined;

    /** Whether it shows for the params its route matched, or turns them down as unmatched. */
    static [ACCEPTS](match: Route["match"]) {
      return !bound || valid(match, bound);
    }

    static preload() {
      if (lazy && !loaded) return fetch();
    }

    protected new() {
      if (rendering()) return;

      const self = this.is;
      const update = (files?: string[]) => {
        const Type = loaded;

        if (!Type?.prototype || !(Type.prototype instanceof Route) || !files?.includes("/" + file)) return;
        if (methodSource(Type, "new") !== BUILT.get(self)) self.built++;
      };

      LOADS.add(self);
      UPDATES.add(update);
      return () => {
        LOADS.delete(self);
        UPDATES.delete(update);
      };
    }

    render(): Component.Node {
      const { route, built } = this;
      const { children } = this.props as { children?: Component.Node };

      if (lazy) used?.add(file);
      if (bound) bind(route, bound);

      if (!route.matched) return null;
      if (!Load[ACCEPTS](route.match)) throw Object.assign(new NotFound(), { [UNMATCHED]: true });
      if (!source) return children;

      if (failed) {
        const { error } = failed;
        if (lazy) failed = undefined;
        throw error;
      }

      if (!loaded) throw fetch();

      const Type = loaded as Model.Type<Route>;
      const params = bound && values(route, bound, rest ? route.router.match(route.path, "*")?.params : route.match);

      if (!(Type.prototype instanceof Route)) return jsx(Type, { ...params });

      const self = this.is;
      const props: Record<string, unknown> = {
        is: (made: Route) => {
          HOSTS.set(made, route.is);
          FILES.set(made, { file, names });
          CURRENT.set(self, made);
          self.pages = undefined;
          folder(made);
          made.get(({ pages }) => {
            const { children } = self.props as { children?: Component.Node };

            self.pages = pages && listed(made, pages, children) !== children ? pages : undefined;
          });
          made.set(null, () => queueMicrotask(() => {
            if (RESET.has(made) && CURRENT.get(self) === made && LOADS.has(self) && route.matched) self.built++;
          }));
        },
      };

      BUILT.set(this.is, methodSource(Type, "new"));

      if (rest) props.to = "*";

      const below = this.pages ? listed(CURRENT.get(self)!, this.pages, children) : children;
      const page = <Type key={`${JSON.stringify(params ?? null)}#${built}`} {...params} {...props}>{below}</Type>;

      return own(page);
    }
  };

  LOADERS.add(Load);

  return Load;
}
