import { Component, get } from '@expressive/mvc';

import { Link } from './link';
import { allRoutes, lexicalRoutes, Route, scopeBase, scopeResolves } from './route';
import type { Router } from './router';
import { fillParams, patternSegment } from './url';

interface Entry {
  path: string;
  label?: string;
  meta?: Record<string, any>;
}

interface Listing {
  entry: Entry;
  to: string;
  base: string;
  page: boolean;
  skip: boolean;
  scope?: Component.Node;
  inner: Listing[];
}

type Declared = { to?: string; children?: Component.Node; label?: string; meta?: Record<string, any>; as?: unknown; redirect?: unknown; none?: boolean };

class NavLinks extends Component {
  route = get(Route);

  List(props: { children?: Component.Node }): Component.Node {
    return <ul>{props.children}</ul>;
  }

  /**
   * Renders a page's entry - an `<li>` with its link, then `children`, by default.
   *
   * `children` is the `List` of pages below it, if any. An override which leaves it out hides those.
   */
  Item(props: { path: string; active: boolean; label?: string; meta?: Record<string, any>; children?: Component.Node }): Component.Node {
    const { path, active, label, children } = props;
    return (
      <li>
        <Link to={path} aria-current={active ? 'page' : undefined}>
          {label ?? (path || '/')}
        </Link>
        {children}
      </li>
    );
  }

  /**
   * Renders a scope with no page of its own - an `<li>` with its `children`, a `List`, by default.
   *
   * Override to put a heading above it - `label` and `meta` describe the scope.
   */
  Group(props: { path: string; active: boolean; label?: string; meta?: Record<string, any>; children?: Component.Node }): Component.Node {
    return <li>{props.children}</li>;
  }

  render(): Component.Node {
    const { route } = this;

    return this.branch(once(listings(route, effective(route), scopeBase(route))));
  }

  private branch(listings: Listing[]): Component.Node {
    const { Item, List, Group } = this;
    const { router } = this.route;

    return (
      <List>
        {listings.map((listing, i) => {
          if (!shown(listing)) return null;

          const inner = listing.inner.length > 0;

          return (
            <Row key={i} listing={listing} router={router} Entry={listing.page || !inner ? Item : Group}>
              {listing.inner.some(shown) && this.branch(listing.inner)}
            </Row>
          );
        })}
      </List>
    );
  }
}

/** Whether a listing gives the nav anything - a page or a bare path to link, or one somewhere below it. */
function shown({ inner, page, skip }: Listing): boolean {
  return !skip && (page || !inner.length || inner.some(shown));
}

function effective(route: Route): Component.Node {
  return (route as unknown as { children: Component.Node }).children;
}

/** Marks a Route class whose own `render` only hosts its routes, as `/dev`'s does. */
const HOSTS = Symbol.for('@expressive/router#hosts');

function rendersOwn(type: typeof Route): boolean {
  for (let T = type; T !== Route && !Object.prototype.hasOwnProperty.call(T, HOSTS); T = Object.getPrototypeOf(T))
    if (Object.prototype.hasOwnProperty.call(T.prototype, 'render')) return true;

  return false;
}

/** The Route an `as` renders around its own children, if it does - the same place in the tree, mounted twice. */
function framed(route: Route): Route | undefined {
  return route.as && route.inner.find((child) => !child.to && child.props.children === effective(route));
}

/** Mounted routes in the order `children` declares them, which a reorder changes - one it doesn't declare keeps its place. */
function declared(inner: Route[], children: Component.Node): Route[] {
  const nodes = lexicalRoutes(children);
  const rank = ({ to }: Route) => nodes.findIndex((node) => node.to === to);
  const known = inner.filter((child) => rank(child) >= 0).sort((a, b) => rank(a) - rank(b));

  return inner.map((child) => rank(child) < 0 ? child : known.shift()!);
}

/** Without index pages for a path already listed - by the section they are in, or an earlier index - unless labelled apart. */
function once(listings: Listing[], section?: Entry): Listing[] {
  let listed = section;

  return listings.filter(({ entry, inner, page, to }) => {
    if (to || !page || inner.length) return true;
    if (listed && (!entry.label || entry.label === listed.label)) return false;

    listed = entry;
    return true;
  });
}

function listings(route: Route | undefined, children: Component.Node, base: string): Listing[] {
  const frame = route && framed(route);

  if (frame) return listings(frame, effective(frame), base);

  if (route?.inner.length)
    return declared(route.inner, children).map((child) => {
      const type = child.constructor as typeof Route;
      const { props } = child as unknown as { props: Declared };
      const { label, meta } = child;

      return listing(child.base, child.to, child, effective(child), { ...props, label, meta }, rendersOwn(type));
    });

  return lexicalRoutes(children).map(({ props, to, type }) =>
    listing(base, to, undefined, (props as Declared).children, props, rendersOwn(type)));
}

function listing(base: string, to: string, route: Route | undefined, children: Component.Node, props: Declared, own: boolean): Listing {
  const path = base + patternSegment(to);
  const routes = allRoutes(children);
  const frame = route && framed(route);
  const entry = { path, label: props.label ?? frame?.label, meta: props.meta ?? frame?.meta };
  const page = !!props.as || own || (!routes && !!children);

  return {
    entry,
    to,
    base,
    page,
    skip: !!props.none || typeof props.redirect == 'string' || to.includes(':') || (!routes && to.includes('*')),
    scope: routes ? children : undefined,
    inner: once(listings(route, children, path), page ? entry : undefined)
  };
}

type EntryType = (props: Entry & { active: boolean; children?: Component.Node }) => Component.Node;

/**
 * Per-item reactive wrapper. `router` arrives as a prop and becomes a managed
 * property; `active` is a getter, so a row re-renders only when its own
 * match flips - same idiom as `Route.matched`, no host hook involved.
 */
class Row extends Component {
  listing?: Listing = undefined;
  router?: Router = undefined;
  Entry?: EntryType = undefined;

  /** Row never suspends itself; no boundary here - a suspending custom
   * `Item` bubbles to NavLinks (or above) rather than blanking one row. */
  fallback = false;

  get active(): boolean {
    const { base, entry, scope, to } = this.listing!;
    const { match, path } = this.router!;

    return scope ? scopeResolves(scope, entry.path, path) : !!match(base, to);
  }

  /** A `:param` here is of a section the nav is inside, so the current URL has its value. */
  get path(): string {
    const { path } = this.listing!.entry;

    return path.includes('/:') ? fillParams(path, {}, this.router!.path) : path;
  }

  render() {
    const { entry } = this.listing!;
    const { active, path } = this;
    const Entry = this.Entry!;

    return <Entry {...entry} path={path} active={active}>{this.props.children}</Entry>;
  }
}

export { NavLinks };
