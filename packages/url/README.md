<h1 align="center">@expressive/url</h1>

<p align="center">
  Class-based declarative router built on Expressive MVC.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@expressive/url"><img alt="NPM" src="https://badge.fury.io/js/%40expressive%2Furl.svg"></a>
</p>

---

A host-agnostic router for [Expressive MVC](https://github.com/gabeklein/expressive). Routes are declared as nested JSX, matching is computed lexically from that tree (not a separate config), and navigation state lives on a reactive `Router` any component can read or drive.

The URL is the state: `Router` keeps its path, query and hash in memory on any host, and `BrowserRouter` binds them to the address bar.

```bash
npm install @expressive/url @expressive/mvc @expressive/react react
```

Agents: models are not trained on Expressive yet. Read `skills/expressive-url/SKILL.md` in this package first.

Published as `@expressive/router` before 0.14. Swap the dependency and import paths; exports are unchanged.

## Declaring routes

Routes nest to mirror the URL. `to` is the pattern segment, `as` is the page (or layout) component. A layout receives its matched children via `children`.

```tsx
import '@expressive/react'; // registers the host adapter
import { BrowserRouter, Route } from '@expressive/url';

<BrowserRouter>
  <Route as={RootLayout}>
    <Route as={HomePage} /> {/* index - matches the parent path */}
    <Route to="blog" as={BlogLayout}>
      <Route as={BlogIndex} /> {/* /blog */}
      <Route to=":slug" as={BlogPost} /> {/* /blog/:slug */}
    </Route>
    <Route to="login" redirect="/" /> {/* matched -> redirects */}
    <Route none as={NotFound} /> {/* no sibling matched */}
  </Route>
</BrowserRouter>;
```

| Prop             | Meaning                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `to`             | URL segment. `:name` captures a param, `*` is a catch-all. Omit for an index route.        |
| `as`             | Component rendered when matched (as a layout, receives `children`).                        |
| `none`           | Matches when no sibling did - scoped to its parent (root = app 404, nested = section 404). |
| `redirect`       | When matched, redirect here instead of rendering.                                          |
| `label` / `meta` | Display name / free-form metadata for nav and breadcrumbs (ignored by matching).           |

Siblings competing for the same slot arbitrate **first-match by declaration order**. Without an ancestor `Router`, a `<Route>` spins up a headless in-memory one; `BrowserRouter` binds to the address bar.

## Reading the match

A page reads the nearest `Route` from context with `get()` and uses its reactive getters:

```tsx
import { Route } from '@expressive/url';

const BlogPost = () => {
  const { match } = Route.get(); // nearest Route in context; subscribes
  return <article>post: {match!.slug}</article>;
};
```

Read `matched` (boolean) in render so same-pattern navigations (`/blog/a` → `/blog/b`) reconcile in place instead of remounting.

## Navigation state, query & fragments

`Router` exposes location as reactive `path`, `query`, `hash`, and derived `url`
surfaces. Query and fragment state round-trip through navigation and history.

```tsx
router.go('/posts?page=2#comments'); // push
router.go('/posts', true); // replace
router.url = '/posts?page=2#comments'; // assigning url navigates

router.query.get('page'); // read - subscribes to just this param
router.query.set('page', '2'); // write - pushes a new entry, like go
router.query.delete('sort'); // delete - also navigates

router.hash; // '' or a leading-# string
router.hash = '#comments'; // pushes through the same settlement path

router.back(); // one entry back
router.go(-2); // move by an arbitrary history delta
```

The map is single-valued (`string` keys and values); repeated URL keys collapse
to the last value. URL-driven changes reconcile the same map in place. The hash
is an opaque, percent-encoded string. Fragment navigation does not scroll or
focus an element automatically.

`go(delta)` truncates finite fractional deltas to integer steps. Zero,
non-finite, and out-of-range deltas do nothing; it never uses `go(0)` as a
reload signal.

## Suspense and navigation settlement

Routes are Suspense boundaries. Pass `fallback` for cold load and use a lazy
page normally:

```tsx
const Post = lazy(() => import('./Post'));

<Route to="posts/:id" fallback={<Spinner />} as={Post} />;
```

In-app navigation runs through protected `Router.navigate(work)`, whose default
uses the host transition scheduler. If the next page or entry guard suspends,
the current screen remains visible until the next one is ready. Cold load still
renders `fallback`.

`router.navigating` remains true through presentation. Read it beside or around
the routed content; overlapping navigation is latest-wins, so superseded work
cannot later change the page, history, or status. For app-driven browser
navigation, the address is written after the screen settles. Browser
Back/Forward and external History API calls necessarily change it first.

Override `navigate(work)` on a Router subclass to stage presentation
differently. Status and ordering wrap the seam, so the override need only run
and settle `work`.

## Links

`Link` renders an `<a>` that navigates internal targets on plain left-click.
Modifier/middle clicks, non-`_self` targets, downloads, and scheme-bearing or
protocol-relative targets remain browser-owned. It exposes its own match state,
so active styling needs no separate component:

```tsx
import { Link } from '@expressive/url';

<Link to="blog">Blog</Link>
<Link to="/posts?page=2" replace>Page 2</Link>
<Link to="https://example.com/docs">External docs</Link>
```

```tsx
// active links by subclassing - read `active` / `match`
class NavLink extends Link {
  render() {
    return (
      <a
        href={this.href}
        onClick={this.go}
        className={this.active ? 'active' : undefined}
        aria-current={this.active ? 'page' : undefined}>
        {this.props.children}
      </a>
    );
  }
}
```

## Redirect

`Redirect` is an error. Throw it while rendering, or from a Component's `new()`,
and the nearest `Route` catches it and navigates - replacing the entry on a cold
load, pushing during in-app navigation:

```tsx
import { Redirect } from '@expressive/url';

class Account extends Component {
  session = get(Session);

  protected new() {
    if (!this.session.user) throw new Redirect('/login');
  }
}
```

A Redirect needs a target: `new Redirect('')` throws - write `'.'` for the
catching Route itself. An async `new()` redirects after the page has shown -
throw before the first `await` to decide before render. In an event handler or
effect, navigate with `Route.get().go(path)` instead. On React, filter
`Redirect` out of `createRoot`'s `onCaughtError`, which logs every error a
boundary catches.

`Route.redirect` also accepts a synchronous or async entry guard. A non-empty
string redirects by the same history rule, a falsy value allows the route, and `null`
cedes the path to the nearest scoped `none` Route:

```tsx
<Route
  to="admin"
  fallback={<Spinner />}
  redirect={async () => (session.authorize() ? undefined : '/login')}
  as={Admin}
/>
```

The router coordinates navigation, not application data. Keep fetching,
mutations, caches, and request cancellation in the route/page control; async
fields suspend through the Route boundary.

## Generated navigation

`NavLinks` renders a navigation tree from the route hierarchy - it walks the declared routes and emits links automatically. Its rendering is built from PascalCase **subcomponents** you override to shape the output:

| Member  | Renders                                                                                         |
| ------- | ----------------------------------------------------------------------------------------------- |
| `Item`  | A page: an `<li>` with a `Link` by the route's `label`, then `children`, the pages below it.    |
| `List`  | The `<ul>` around a level of entries.                                                           |
| `Group` | A scope with no page: an `<li>` with its `children` - override to give it a heading.            |

```tsx
import { Component } from '@expressive/mvc';
import { NavLinks } from '@expressive/url';

class SideNav extends NavLinks {
  List({ children }: { children?: Component.Node }) {
    return <ul className="side">{children}</ul>;
  }

  Group({ label, children }: { label?: string; children?: Component.Node }) {
    return (
      <li>
        <h3>{label}</h3>
        {children}
      </li>
    );
  }
}
```

`Item` and `Group` receive the route's `path`, `label` and `meta` as props, plus `active` and `children`, the `List` of what is below. An `Item` which leaves out `children` hides those pages. A `List` other than `<ul>` or `<ol>` needs its own `Item` and `Group`, without `<li>`. A `Group` is `active` when a route below it matches, as `Route.matched`. A route's shape comes from its JSX props and a `render()` override - like matching, NavLinks doesn't read class fields - so a `NavLinks` placed before its routes (a sidebar ahead of the page) lists them on its first render, server rendering included. A route is a page link if its JSX declares `as`, its class overrides `render()`, or has content of its own; otherwise its routes form a `Group`. Routes with `none` or a string `redirect` are left out, as are `:param` routes and catch-alls with their children - their URLs need data, so render those links yourself; a function guard is listed. Class fields and values assigned at runtime - in `new()`, instruction fields, getters - don't change whether a route is a page or skipped; a computed `to`, `label` or `meta` shows once the route mounts. Routes rendered inside other components, routes a nested scope adds through `get children()`, and siblings after a `NavLinks` placed between routes appear once they mount.

These members are overridable reactive subcomponents bound to the live instance - the same mechanism `Component` provides, via [subcomponents](https://github.com/gabeklein/expressive/blob/main/packages/react/README.md#subcomponents).

## Runtime boundaries

- `Router` is headless and keeps in-memory history - use it for tests and
  non-browser hosts.
- `BrowserRouter` binds the browser address and History API.
- Server rendering does not share a global router between requests, but the
  package is not an SSR routing/data/hydration system.
- React Native can use `Router`; `BrowserRouter`, `Link`, and `NavLinks` are
  browser/DOM-facing.

The supported location model is pathname, single-valued query parameters, and
an opaque fragment. Basename mounting, arbitrary history state, automatic
scroll-to-anchor, scroll restoration, navigation blocking, and data-router APIs
are not currently built in.

---

Routes are plain `@expressive/mvc` Components, so they render under any Expressive host adapter.

Full guide and examples → **[expressive.dev/web/router](https://expressive.dev/web/router)**

## License

MIT
