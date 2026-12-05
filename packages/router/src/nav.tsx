import { Component, get, Model } from '@expressive/mvc';

import { Link } from './link';
import { allRoutes, lexicalRoutes, Route, scopeBase, scopeResolves } from './route';
import type { Router } from './router';
import { patternSegment } from './url';

declare namespace NavLinks {
  /**
   * A route as NavLinks lists it.
   *
   * Shape follows the declaration - JSX props over class field defaults - so the first render,
   * on a server too, lists routes declared after the NavLinks. `to`, `label` and `meta` go live on mount.
   */
  interface Entry {
    /** Absolute path, as `Route.path`. */
    path: string;
    label?: string;
    meta?: Record<string, any>;
  }
}

interface Listing {
  entry: NavLinks.Entry;
  to: string;
  base: string;
  page: boolean;
  skip: boolean;
  scope?: Component.Node;
  inner: Listing[];
}

const SHAPE = ['to', 'as', 'label', 'meta', 'none', 'redirect'];

type Declared = { to?: string; children?: Component.Node; label?: string; meta?: Record<string, any>; as?: unknown; redirect?: unknown; none?: boolean };

class NavLinks extends Component {
  route = get(Route);

  List(props: { children?: Component.Node }): Component.Node {
    return <ul>{props.children}</ul>;
  }

  Item(props: { route: NavLinks.Entry; active: boolean; label?: string; meta: NavLinks.Entry['meta'] }): Component.Node {
    const { route, active, label } = props;
    return (
      <Link to={route.path} aria-current={active ? 'page' : undefined}>
        {label ?? route.path}
      </Link>
    );
  }

  /**
   * Renders an anonymous (group) node. Default is transparent - flattens by
   * passing children through. Override to wrap a group in a heading/section
   * (the node's `label`/`meta` describe it), turning tree structure into nav
   * sections with no explicit navigation layer.
   */
  Group(props: { route: NavLinks.Entry; active: boolean; children?: Component.Node }): Component.Node {
    return props.children;
  }

  render(): Component.Node {
    const { route } = this;

    return this.branch(listings(route, effective(route), scopeBase(route)));
  }

  private branch(listings: Listing[]): Component.Node {
    const { Item, List, Group } = this;
    const { router } = this.route;

    return (
      <List>
        {listings.map((listing, i) => {
          if (listing.skip) return null;

          const inner = listing.inner.length ? this.branch(listing.inner) : null;

          return (
            <Row key={i} listing={listing} router={router} Item={Item} Group={listing.page || !inner ? undefined : Group}>
              {inner}
            </Row>
          );
        })}
      </List>
    );
  }
}

function effective(route: Route): Component.Node {
  return (route as unknown as { children: Component.Node }).children;
}

function rendersOwn(type: typeof Route): boolean {
  for (let T = type; T !== Route; T = Object.getPrototypeOf(T))
    if (Object.prototype.hasOwnProperty.call(T.prototype, 'render')) return true;

  return false;
}

function listings(route: Route | undefined, children: Component.Node, base: string): Listing[] {
  if (route?.inner.length)
    return route.inner.map((child) => {
      const type = child.constructor as typeof Route;
      const { props } = child as unknown as { props: Declared };
      const { label, meta } = child;

      return listing(child.base, child.to, child, effective(child), { ...shape(type, props), label, meta }, rendersOwn(type));
    });

  return lexicalRoutes(children).map(({ props, type }) => {
    const declared = shape(type, props);

    return listing(base, declared.to!, undefined, props.children, declared, rendersOwn(type));
  });
}

const DEFAULTS = new WeakMap<typeof Route, Declared>();

function defaults(type: typeof Route): Declared {
  let found = DEFAULTS.get(type);

  if (!found) {
    const route = new type();
    const values: Record<string, unknown> = { to: '' };

    for (const key of SHAPE) {
      const value = (route as unknown as Record<string, unknown>)[key];

      if (value !== undefined && typeof value != 'symbol') values[key] = value;
    }

    release(route);
    DEFAULTS.set(type, found = values);
  }

  return found;
}

function release(model: Model) {
  for (const value of Object.values(model))
    if (value instanceof Model) release(value);

  model.set(null);
}

function shape(type: typeof Route, props: Declared): Declared {
  return { ...defaults(type), ...props };
}

function listing(base: string, to: string, route: Route | undefined, children: Component.Node, props: Declared, own: boolean): Listing {
  const path = base + patternSegment(to);
  const routes = allRoutes(children);

  return {
    entry: { path, label: props.label, meta: props.meta },
    to,
    base,
    page: !!props.as || own || (!routes && !!children),
    skip: !!props.none || typeof props.redirect == 'string',
    scope: routes ? children : undefined,
    inner: listings(route, children, path)
  };
}

type ItemType = (props: { route: NavLinks.Entry; active: boolean; label?: string; meta: NavLinks.Entry['meta'] }) => Component.Node;
type GroupType = (props: { route: NavLinks.Entry; active: boolean; children?: Component.Node }) => Component.Node;

/**
 * Per-item reactive wrapper. `router` arrives as a prop and becomes a managed
 * property; `active` is a getter, so a row re-renders only when its own
 * match flips - same idiom as `Route.matched`, no host hook involved.
 */
class Row extends Component {
  listing?: Listing = undefined;
  router?: Router = undefined;
  Item?: ItemType = undefined;
  Group?: GroupType = undefined;

  /** Row never suspends itself; no boundary here - a suspending custom
   * `Item` bubbles to NavLinks (or above) rather than blanking one row. */
  fallback = false;

  get active(): boolean {
    const { base, entry, scope, to } = this.listing!;
    const { match, path } = this.router!;

    return scope ? scopeResolves(scope, entry.path, path) : !!match(base, to);
  }

  render() {
    const { entry } = this.listing!;
    const { Group, active } = this;
    const Item = this.Item!;

    if (Group)
      return <Group route={entry} active={active}>{this.props.children}</Group>;

    return (
      <>
        <Item route={entry} active={active} label={entry.label} meta={entry.meta} />
        {this.props.children}
      </>
    );
  }
}

export { NavLinks };
