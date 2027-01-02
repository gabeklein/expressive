import { Component, Context, Model, pending, set, unbind } from '@expressive/mvc';
import { event, touch } from '@expressive/mvc/observable';
import { childrenOf, Fragment, isElement, propsOf, typeOf } from '@expressive/jsx/jsx-runtime';
import type { JSX } from '@expressive/jsx/jsx-runtime';

import { HOLD, LOCATION, isRedirect } from './redirect';
import { Router, uncommitted } from './router';
import { fillParams, fullPattern, matchPattern, paramNames, patternSegment } from './url';

const PARAMS = new WeakMap<Route, Record<string, string> | undefined>();
const CHILDREN = new WeakMap<Route, Route[]>();
const REDIRECTING = new WeakSet<Router>();
const SLOT = new WeakMap<Route, Slot>();

/** The space each guard last allowed. */
const ALLOWED = new WeakMap<Route, string>();
/** Params and content to keep while a guard has yet to allow new ones. */
const KEPT = new WeakMap<Route, Record<string, string> | undefined>();
const SHOWN = new WeakMap<Route, Component.Node>();
const VERDICT = Symbol('verdict');

class Slot extends Model {}

type Async<T> = T | Promise<T>;

declare namespace Route {
  /**
   * Param-swap argument for `go` - the route's path params (`:name` segments
   * of its pattern), as overrides merged over the current match. These are the
   * `match` namespace, distinct from `query` (the `?search` map): path params
   * are positional and identify the matched resource, query params refine it.
   * Lenient `string` keys: path params have no per-route declared type, so keys
   * aren't statically checked.
   */
  type Params = Record<string, string>;
}

export class Route extends Component {
  router = set(() => this.get(Router, false) || new Router());

  /** Component wrapping matched content - a function or class element type
   * (a fellow Route subclass included), but not an intrinsic host tag.
   *
   * Under a catch-all `to`, a Route subclass renders with `to="*"` - it matches the rest, read as `match['*']`. */
  as?: Exclude<JSX.ElementType, string> = undefined;

  /**
   * URL pattern segment, composed against the parent's path.
   *
   * `:name` captures a param; a trailing `*` matches the remaining segments as `params['*']`.
   * Omit for an index route. A leading `/` ignores the parent's base.
   */
  to: string = '';

  /** Consumer-agnostic display name (ignored by matching) - for NavLinks,
   * breadcrumbs, titles. Non-text extras live in `meta`. */
  label?: string = undefined;

  /** Free-form metadata (ignored by matching) for what `label` can't express -
   * icons, ordering, badges - without a Route subclass. */
  meta?: Record<string, any> = undefined;

  /**
   * Entry guard. A static string redirects there when matched - once per
   * entry, replacing the history entry on a cold load and pushing during
   * in-app navigation. A function is evaluated on entry to this route's matched space:
   * a truthy string redirects, a falsy result (`''`/`undefined`) allows normal
   * render, and `null` force-404s - the route cedes the path so its scope falls
   * through to the nearest `none`. May be async - the route's `fallback` shows
   * while the decision pends. The verdict is cached per concrete path of the
   * route's own pattern: re-evaluated on re-entry or when its own params change.
   */
  redirect?: string | (() => Async<string | void | null>) = undefined;

  /** Matches when nothing else in this scope did. Scoped to its parent: a
   * root-level none Route is the app 404, a nested one the section 404. */
  none = false;

  /** Nearest mounted Route ancestor within this Router, if any. */
  readonly parent: Route | undefined = set(() => {
    const parent = this.get(Route, false);
    return parent?.router.is === this.router.is ? parent : undefined;
  }, false);

  /** Registered child Routes, in declaration order. Reactive. */
  inner: Route[] = [];

  /** Base path inherited from parent Route (empty at the root). */
  get base(): string {
    const { parent } = this;
    return parent ? parent.base + this.router.segment(parent.to) : '';
  }

  /** Captured params from the current match, or `undefined` when unmatched.
   *
   * A route with routes inside has its own params while one of those matches.
   * Each `:name` is decoded, or as written when it doesn't decode. `*` stays as in the URL.
   * Params a `redirect` here or above has yet to allow are not shown: the last allowed stay until it does.
   * Stable identity across reads when captures are unchanged. */
  get match(): Record<string, string> | undefined {
    const next = captured(this);

    if (barred(this, true)) return KEPT.get(this.is);

    if (next) KEPT.set(this.is, next);

    return next;
  }

  /**
   * Boolean derivative of `match`, read in render instead of `match` so
   * same-pattern navigations (`/posts/foo` -> `/posts/bar`) don't re-render the
   * Route - the boolean is unchanged, so the page reconciles in place.
   */
  get matched(): boolean {
    const { parent } = this;

    if (this.none)
      return parent ? parent.matched && !parent.matches.length : false;

    if (isRoot(this)) return true;

    const { children } = this;

    if (allRoutes(children))
      return scopeResolves(children, scopeBase(this), this.router.path);

    return !!captured(this);
  }

  /** This Route's own absolute path (base joined with its segment). */
  get path(): string {
    return this.none ? this.base : this.base + this.router.segment(this.to);
  }

  /**
   * The matched child Route: `undefined` if none, `null` if ambiguous (>1).
   * Redirect/none excluded; see-through scopes seen through to children.
   */
  get active(): Route | undefined | null {
    const { match, path, rejected } = this.router;
    let found: Route | undefined;

    const scan = (routes: Route[]): boolean => {
      for (const route of routes) {
        if (exempt(route)) continue;
        if (allRoutes(route.children)) {
          if (scan(route.inner)) return true;
          continue;
        }
        if (!match(route.base, route.to) || rejected === path) continue;
        if (found) return true;
        found = route;
      }
      return false;
    };

    return scan(this.inner) ? null : found;
  }

  /**
   * Paths of currently-matched child routes, declaration order. A flat
   * projection (no live Route refs), safe to read reactively.
   */
  get matches(): string[] {
    const { match, path, rejected } = this.router;
    const collect = (routes: Route[]): string[] =>
      routes.flatMap((route) => {
        if (exempt(route)) return [];
        if (!allRoutes(route.children))
          return match(route.base, route.to) && rejected !== path ? [route.path] : [];

        // A scope counts via a matched descendant, or its own section none Route.
        const deep = collect(route.inner);
        return deep.length ? deep
          : scopeResolves(route.children, scopeBase(route), path) ? [route.path] : [];
      });

    return collect(this.inner);
  }

  /**
   * Live query map from the active Router. Global (not route-scoped) - every
   * Route sees the same params, unlike `match` which is this Route's captures.
   * Read `query.get('foo')`; writes navigate, same as on Router.
   */
  query = set(() => this.router.query);

  /** Directory-style anchor for relative navigation. */
  get anchor(): string {
    return this.router.anchor(this);
  }

  /**
   * This scope's child routes - the effective set matching and render consult.
   * Defaults to the children declared via JSX. Override this getter (a subclass
   * extension seam) to opine on them - add, remove, or reorder - composing on
   * `super.children`; both matching and render read the result, so contributed
   * routes participate in this scope's control flow as if declared. Memoized by
   * the framework (recomputes when `props` change), so contributed routes have
   * stable identity within a render pass.
   *
   * Distinct from `this.props.children` (the raw JSX prop, the default here):
   * this getter is the *effective* child set the router consults, which an
   * override may augment or replace.
   */
  protected get children(): Component.Node {
    return (this.props as { children?: Component.Node }).children;
  }

  /** Resolve a relative url against this Route's anchor; absolute and external urls pass through. */
  resolve(url: string): string {
    return this.router.resolve(this, url);
  }

  /**
   * Navigate relative to this Route, or move through history by a number of entries.
   *
   * A string resolves against its anchor - `'.'` is the route itself.
   * An object sets this route's own params in place, encoding each; a param it does not declare throws, as does an empty, `.` or `..` value.
   * A falsy `to` does nothing, so a target that may be missing passes straight in.
   * Throws if the result still holds an unresolved `:param`. `replace` overwrites the current entry, or a push yet to land.
   */
  go(to?: string | number | Route.Params | false | null | void, replace = false) {
    if (!to) return;

    if (typeof to === 'number') return this.router.go(to);

    let path: string;

    if (typeof to === 'string')
      path = this.resolve(to);
    else {
      const own = paramNames(this.to);
      for (const key in to)
        if (!own.includes(key))
          throw new Error(`Route "${this.to}" cannot set param "${key}" - it owns only [${own.join(', ') || 'none'}]. Inherited or unrelated params can't be set here; navigate to the owning route or an absolute path.`);

      path = fillParams(this.path, to, this.match && this.router.path);
    }

    if (path.includes('/:'))
      throw new Error(`Cannot navigate to "${path}" from unmatched Route "${this.to}" - it has unresolved parameters.`);

    if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);

    this.router.go(path, replace);
  }

  /**
   * Handles a thrown `Redirect` - navigates to its `to`. A pushed navigation keeps the current screen
   * where the host holds (dom, React 18+); otherwise `fallback` shows until it lands. Any other error
   * passes to the next boundary up.
   *
   * An override handling its own errors returns `super.catch(error)` for the rest.
   */
  catch(error: Error): Promise<void> | void {
    return follow(this, error) || Promise.reject(error);
  }

  /**
   * Content shown while matched - the `as` element around `children`, or
   * `children` alone. A subclass override is its page: Route still gates it on
   * match, guards and redirects, and runs it only when matched. Call
   * `super.render()` to place the default content.
   */
  render(): Component.Node {
    const { as: Component, children, to } = this;

    if (!Component) return children;

    const Page = Component as typeof Route;
    const splat = Route.is(Page) && /(^|\/)\*$/.test(to);

    return splat ? <Page to="*">{children}</Page> : <Component>{children}</Component>;
  }
}

let mounted = 0;
let release: (() => boolean) | undefined;

Route.on({
  setup(self) {
    Object.defineProperty(self, HOLD, { get: () => uncommitted(self.router) });
    Object.defineProperty(self, LOCATION, { get(this: Route) { return this.router.url; } });
    Object.defineProperty(self, 'render', {
      configurable: true,
      writable: true,
      value: frame
    });

    if (!mounted++)
      release = Model.on({ catch: rejected });

    return () => {
      if (!--mounted) release!();
    };
  }
});

/** A `Redirect` rejected from an async `new()` - the nearest Route navigates, unless it was left meanwhile. */
function rejected(this: Model, error: unknown, kind: string) {
  if (kind == 'setup' && isRedirect(error)) {
    const route = this instanceof Route ? this : this.get(Route, false);

    if (route && (!route.matched || follow(route, error))) return;
  }

  return error;
}

/** Navigate to a caught `Redirect`, settling once the navigation lands; `undefined` if not one, or one caught mid-redirect. */
function follow(route: Route, error: unknown): Promise<void> | undefined {
  const { router } = route;

  if (!isRedirect(error) || REDIRECTING.has(router)) return;

  REDIRECTING.add(router);

  return (async () => {
    try {
      route.go(error.to, true);

      await landed(router);
    } finally {
      REDIRECTING.delete(router);
    }
  })();
}

/** Once no navigation is under way. */
async function landed(router: Router) {
  if (router.navigating)
    await new Promise<void>((done) => {
      router.set('navigating', () => {
        done();
        return null;
      });
    });
}

function frame(this: Route): Component.Node {
  const { is: self } = this;
  const above = enclosing(this);

  if (above) {
    register(above.is, self);

    if (barred(above)) return SHOWN.get(self);
  }

  const out = framed.call(this);

  SHOWN.set(self, out);
  return out;
}

function framed(this: Route): Component.Node {
  const { is: self } = this;
  const out = content.call(this);

  if (out == null || typeof out == 'boolean') return out;

  let slot = SLOT.get(self);

  if (!slot) SLOT.set(self, slot = Context.get(self).push(Slot).get(Slot));

  return <Component for={slot}>{out}</Component>;
}

/** The parent, for a route in its content rather than in its `fallback`. */
function enclosing(route: Route): Route | undefined {
  const { parent } = route;
  const slot = parent && SLOT.get(parent.is);

  return slot && route.is.get(Slot, false) === slot ? parent : undefined;
}

function content(this: Route): Component.Node {
  const { is: self, matched, redirect, router } = this;
  const parent = enclosing(this);

  if (!matched && redirect) {
    GUARD.delete(self);
    // Its page may stay on screen until the navigation lands, or return if that is replaced.
    landed(router.is).then(() => self.matched || ALLOWED.delete(self));
  }

  // `path` read via our own proxy so re-arbitration re-renders us.
  if (parent && this.as && cedes(parent, self, () => router.path))
    return null;

  if (typeof redirect === 'string' && !matched)
    return null;

  if (redirect) {
    const { path } = router;
    const target = guard(self, redirect);
    if (target) return send(self, target);
    if (router.rejected === path) return null;
  }

  let T = self.constructor as typeof Route;
  let desc: PropertyDescriptor | undefined;

  while (!(desc = Object.getOwnPropertyDescriptor(T.prototype, 'render')))
    T = Object.getPrototypeOf(T);

  if (matched) return unbind(desc.get || desc.value).call(this);
  if (T !== Route) return null;

  const { children } = this;

  return allRoutes(children) ? children : null;
}

const GUARD = new WeakMap<Route, { redirect: Route['redirect']; space: string; to?: string; sent?: boolean; promise?: Promise<string | undefined>; error?: unknown }>();

/**
 * Resolve a `redirect` verdict for an entered route - a string is its own. Caches the verdict
 * per entry (keyed by the guard fn and the concrete path its own pattern
 * consumes, so a param change re-enters); an async guard throws its pending promise
 * (suspense -> the route's `fallback`) until it settles, then the cached result
 * is returned on retry. The cache is dropped on leave (see render), so returning
 * to the space re-runs the guard.
 */
function guard(route: Route, redirect: NonNullable<Route['redirect']>): string | undefined {
  if (!route.matched) return;

  reveal(route);

  let g = GUARD.get(route);
  const at = space(route);

  if (!g || g.redirect !== redirect || g.space !== at)
    GUARD.set(route, g = typeof redirect == 'string' ? { redirect, space: at, to: redirect } : { redirect, space: at });

  if ('to' in g) return g.to;
  if ('error' in g) throw g.error;
  if (g.promise) throw g.promise;

  function gate(to: string | void | null): string | undefined {
    const { router } = route;
    if (to === null) router.rejected = router.path;
    else if (router.rejected === router.path) router.rejected = '';
    g!.promise = undefined;
    if (GUARD.get(route) === g) allow(route, to ? undefined : to === null ? to : at);
    return g!.to = to || undefined;
  }

  const outer = deciding;
  let result: Async<string | void | null>;

  deciding = route;

  try {
    result = (redirect as () => Async<string | void | null>)();
  } finally {
    deciding = outer;
  }

  if (result instanceof Promise)
    throw g.promise = result.then(gate, (error) => {
      g!.error = error;
      throw error;
    });

  return gate(result);
}

/** Record the space a guard allows, if it does, and show its params to what waited for them. */
function allow(route: Route, at?: string | null) {
  if (at == null) ALLOWED.delete(route);
  else if (ALLOWED.get(route) !== at) {
    ALLOWED.set(route, at);
    pending(() => event(route, VERDICT));
  }
}

/**
 * Whether a guard here or above has yet to allow the current path. Tracked through `route` until it does.
 * With `self`, a guard here counts only once it has allowed something - a `fallback` reads its first params.
 */
function barred(route: Route, self?: boolean): boolean {
  for (let at: Route | undefined = route; at; at = enclosing(at)) {
    const { is } = at;
    const first = self && is === route.is && !ALLOWED.has(is);

    if (typeof is.redirect == 'function' && !first && is.matched && ALLOWED.get(is) !== space(is)) {
      touch(at, VERDICT);
      // Read through `at` - losing its guard or its match lifts this too.
      return !!at.redirect && at.matched;
    }
  }

  return false;
}

const REVEALED = new WeakSet<Route>();
let deciding: Route | undefined;

/** Let a guard see the params it decides on - `match` read from the instance itself, or as the guard is called, is never held back. */
function reveal(route: Route) {
  if (REVEALED.has(route)) return;

  const match = Object.getOwnPropertyDescriptor(route, 'match')!;

  REVEALED.add(route);
  Object.defineProperty(route, 'match', {
    ...match,
    get(this: Route) {
      const held = match.get!.call(this);
      const above = enclosing(route);

      return (this === route || deciding === route) && !(above && barred(above)) ? captured(route) : held;
    }
  });
}

/** Captured params from the current path, whatever a guard says of them. */
function captured(route: Route): Record<string, string> | undefined {
  // Key by the real instance - this runs under observer proxies too,
  // and per-proxy entries would break identity stability across contexts.
  const self = route.is;
  const next = route.router.match(route.base, route.to)?.params || above(route);
  const prev = PARAMS.get(self);

  if (next && prev) {
    const keys = Object.keys(next);

    if (keys.length === Object.keys(prev).length && keys.every((key) => prev[key] === next[key]))
      return prev;
  }

  PARAMS.set(self, next);
  return next;
}

/** Navigate to a route's redirect verdict - once per verdict, however often the route renders. */
function send(route: Route, to: string) {
  const verdict = GUARD.get(route)!;

  if (!verdict.sent) {
    verdict.sent = true;
    route.go(to, true);
  }

  return null;
}

/** Params of a layout's own path while the page shown is one below it. */
function above(route: Route): Record<string, string> | undefined {
  const { children } = route as unknown as { children: Component.Node };

  if (route.none || !allRoutes(children) || !route.matched) return;

  const found = route.router.match(route.path, '*');

  if (!found) return;

  const { '*': _, ...params } = found.params;

  return params;
}

/**
 * Exempt from sibling arbitration and match collection: a content-less
 * static-string redirect, or a `none` fallback. A *function* guard is a real
 * contender - it participates in matching until it actually redirects.
 */
function exempt(node: { redirect?: unknown; none?: boolean }): boolean {
  return node.none || typeof node.redirect === 'string';
}

/**
 * Route nodes declared directly within `children`, Fragments flattened (same
 * base) and non-Route nodes skipped, each paired with its `to` segment. The
 * shared lexical-walk primitive behind the see-through gate and `as`-arbitration.
 */
export function lexicalRoutes(children: Component.Node) {
  const out: { props: RouteProps; to: string; type: typeof Route }[] = [];

  for (const node of childrenOf(children)) {
    if (!isElement(node)) continue;

    const type = typeOf(node);
    if (type === Fragment) {
      out.push(...lexicalRoutes((propsOf(node) as RouteProps).children));
      continue;
    }
    if (!Route.is(type)) continue;

    const props = propsOf(node) as RouteProps;
    out.push({ props, to: typeof props.to === 'string' ? props.to : '', type });
  }

  return out;
}

/** Does `children` hold a direct none Route? Such a scope resolves to it. */
function hasNone(children: Component.Node): boolean {
  return lexicalRoutes(children).some(({ props }) => props.none);
}

/** Is `path` inside `base`'s subtree? The root base ('') contains everything. */
function within(base: string, path: string): boolean {
  return !base || matchPattern(base + '/*', path) !== null;
}

/**
 * A parent-less Route with no `to` prop is its own root - always matched,
 * capturing everything below. (Explicit `to=""` at root stays an index.)
 */
function isRoot(route: Route): boolean {
  return !route.parent && !!route.props && !('to' in route.props);
}

/** The concrete prefix of the current path consumed by a route's own pattern. */
function space(route: Route): string {
  const depth = scopeBase(route).split('/').filter(Boolean).length;
  return route.router.path.split('/').filter(Boolean).slice(0, depth).join('/');
}

/** The base a scope's children compose against (own base + segment). */
export function scopeBase(route: Route): string {
  return route.base + route.router.segment(route.to);
}

type RouteProps = {
  to?: string;
  label?: string;
  meta?: Record<string, any>;
  as?: unknown;
  redirect?: string | (() => Async<string | null | void>);
  none?: boolean;
  children?: Component.Node;
};

/**
 * Does the scope described by `children` (composed against `base`) claim
 * `path`? A synchronous, lexical walk of the JSX - the see-through opt-out
 * gate, and the single arbiter behind `matched` and `as`-slot arbitration.
 * A scope claims via a descendant match, or via its own `none` Route, which
 * catches anything within its base; without one it is never a greedy prefix.
 * Blind to class-field `to` and component-internal routes (the
 * `*`-delegation case) - the documented limits of the lexical model.
 */
export function scopeResolves(children: Component.Node, base: string, path: string): boolean {
  const claimed = lexicalRoutes(children).some(({ props, to }) => {
    if (exempt(props)) return false;

    return allRoutes(props.children)
      ? scopeResolves(props.children, base + patternSegment(to), path)
      : matchPattern(fullPattern(base, to), path) !== null;
  });

  return claimed || (hasNone(children) && within(base, path));
}

type Contender = {
  /** Absolute path this Route claims. */
  path: string;
  /** Its own pattern - an index and a catch-all beside it claim one path. */
  to: string;
  /** Whether it claims (matches) a given path. */
  matches: (path: string) => boolean;
};

/**
 * Whether `child` should cede `parent`'s single `as`-slot to an earlier rival.
 * First contender (declaration order) matching the path wins. `path` is a thunk,
 * read only once a real rivalry exists, so a solitary match stays unsubscribed.
 */
function cedes(parent: Route, child: Route, path: () => string): boolean {
  if (exempt(child)) return false;

  // Past the memo, which lags `props` while rendering.
  const children = Reflect.get(Object.getPrototypeOf(parent.is), 'children', parent);
  const rivals = possible(children, scopeBase(parent));
  const own = (rival: Contender) => rival.path === child.path && rival.to === child.to;
  if (rivals.length < 2 || !rivals.some(own)) return false;

  const at = path();
  for (const rival of rivals)
    if (rival.matches(at))
      return !own(rival);

  return true;
}

/**
 * The `as`-bearing Route nodes declared directly within `children`, in
 * declaration order, each paired with its claimed path and a match test.
 * Recurses Fragments, stops at nested Route scopes. Lexical only (reads `to`).
 */
function possible(children: Component.Node, base: string): Contender[] {
  return lexicalRoutes(children)
    .filter(({ props }) => props.as && !exempt(props))
    .map(({ props, to }) => ({
      path: base + patternSegment(to),
      to,
      matches: allRoutes(props.children)
        ? (path: string) => scopeResolves(props.children, base + patternSegment(to), path)
        : (path: string) => matchPattern(fullPattern(base, to), path) !== null,
    }));
}

export function allRoutes(children: Component.Node): boolean {
  const nodes = childrenOf(children);

  return nodes.length > 0 && nodes.every((node) => {
    if (!isElement(node)) return false;
    const type = typeOf(node);
    if (type === Fragment)
      return allRoutes((propsOf(node) as RouteProps).children);
    return Route.is(type);
  });
}

/** Every path matched by `pattern` also falls within `claim`: each claim
 * segment covers its counterpart (`:param` covers any segment; literals
 * compare case-insensitively and never cover a param or `*`). */
function coveredBy(claim: string, pattern: string): boolean {
  const over = claim.split('/');
  const under = pattern.split('/');

  return under.length >= over.length && over.every((seg, i) =>
    seg.startsWith(':') || seg.toLowerCase() === under[i].toLowerCase());
}

/** Throw for a statically-dead sibling: a none-bearing scope claims every
 * path under its segment, so a later sibling within it can never match. */
function assertReachable(children: Component.Node, base: string): void {
  const claims: string[] = [];

  for (const { props, to } of lexicalRoutes(children)) {
    if (exempt(props)) continue;

    const path = base + patternSegment(to);
    const claim = claims.find((c) => coveredBy(c, path));

    if (claim !== undefined)
      throw new Error(
        `Route "${path}" is unreachable: an earlier sibling holds a none Route, claiming everything under "${claim}".`
      );

    if (allRoutes(props.children) && hasNone(props.children))
      claims.push(path);
  }
}

function register(parent: Route, child: Route) {
  let list = CHILDREN.get(parent);

  if (list) {
    if (list.includes(child)) return;
  } else {
    assertReachable(parent.props.children, scopeBase(parent));
    list = [];
    CHILDREN.set(parent, list);
  }

  list.push(child);
  parent.inner = list.slice();
  deepened(parent);

  child.set(null, () => {
    list!.splice(list!.indexOf(child), 1);
    if (!list!.length) CHILDREN.delete(parent);
    if (!parent.get(null)) parent.inner = list!.slice();
    deepened(parent);
  });
}

/** Tell the routes above that one further down came or went, as `active` and `matches` look past their own. */
function deepened({ parent }: Route) {
  for (let at = parent; at; at = at.parent)
    at.inner = at.inner.slice();
}
