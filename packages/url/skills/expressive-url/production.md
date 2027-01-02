# Router production guide

Companion to [SKILL.md](SKILL.md). The router owns matching, location,
history, guards, and presentation settlement. Domain `Model` owns data,
mutations, caching, retry, and request cancellation.

## Choose the router

| Need                                          | Use                                                                                                    |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Browser address + History API                 | `<BrowserRouter>`                                                                                      |
| Unit/integration test without browser history | `Router.new({ path })` + `<Component for>`                                                             |
| React Native or another non-browser host      | `Router`; render host navigation UI                                                                    |
| Existing framework router                     | Keep it and bridge route values into MVC; do not add `@expressive/url` during an unrelated refactor |
| File routes, prerendering, server code        | `@expressive/web`, built on this package                                                               |
| Request-time SSR, loader data                 | The framework's router                                                                                 |

A parent-less `Route` creates a private headless Router - fine for small tests.
Provide the router explicitly when its starting path or lifetime matters.

```tsx
const router = Router.new({ path: '/projects/42' });

render(
  <Component for={router}>
    <AppRoutes />
  </Component>
);

router.set(null);
```

## Page data belongs to a Model

No router loaders, actions, fetchers, cache, or revalidation APIs. A page
`Component` or owned domain `Model` reads the nearest Route and loads the data
itself:

```tsx
class ProjectPage extends Component {
  route = get(Route);
  project = set<Project | Error>();
  fallback = <Spinner />;
  _id?: string;

  protected new() {
    this.load(this.route.match!.id);

    this.get(({ route }) => {
      const id = route.match?.id;
      if (id) this.load(id);
    });
  }

  async load(id: string) {
    if (id === this._id) return;
    this._id = id;

    const project = await fetch(`/api/projects/${id}`).then(
      (res) => (res.ok ? res.json() : new Error('Project unavailable')),
      (error) => error
    );

    if (id === this._id) this.project = project;
  }

  render() {
    const { project } = this;
    if (project instanceof Error) return <p>{project.message}</p>;
    return <ProjectView project={project} />;
  }
}

<Route to="projects/:id" as={ProjectPage} />;
```

`new()` starts the first load and the placeholder suspends the page until it
lands - during a held navigation an effect waits for placement, which the
suspended page never reaches. The effect loads each later id; the previous
project stays visible until the next lands, and a superseded id's result is
dropped. A failure settles the placeholder too, as an `Error` rendered inline.

Navigation latest-wins guards router state and history, not application
requests. Abort or generation-check expensive and side-effecting work in its
owning instance. Do not add an effect on the Router merely to relocate domain work.

Use an entry guard for entry policy or redirect/not-found arbitration, not as a
general loader:

- string: redirect - replacing the entry on a cold load, pushing during in-app navigation;
- `undefined` or `''`: allow;
- `null`: cede to the nearest scoped `none` Route.

## Presentation settlement

Every navigation (`go`, `Link`, query mutation, memory `back`/`go(delta)`,
popstate, or external History API call) runs through protected
`Router.navigate(work)`, which React's adapter applies non-urgently by default.

- Cold load: the matched Route's `fallback` renders while it suspends.
- In-app navigation: the outgoing screen holds until the next is ready.
- Overlap: only the latest navigation may apply work, commit history, or clear
  `navigating`.
- Destruction: delayed work does not commit after the router is destroyed.

`router.navigating` spans the call through presentation. Read it in a sibling
or wrapper around routed content - a component that both reads it urgently and
rebuilds the deferred route content can forfeit the hold.

To scroll a new page to the top, run a browser effect when `navigating` changes from true to false. Watching `path` scrolls the outgoing page while it is held; `navigating` also turns on Back and on query writes, so compare `path` with the last one settled.

```tsx
function Status() {
  const { navigating } = BrowserRouter.get();
  return <progress aria-label="Loading page" hidden={!navigating} />;
}
```

For `go`, `Link`, and query mutations, BrowserRouter writes the address after
the screen settles. Back/Forward (including `back`/`go(delta)`, which delegate to
`history.go`) and external History calls change the address before the router
receives them.

Override `navigate(work)` only for a presentation mechanism that can run and
settle the supplied work. Status and latest-wins ordering wrap the override; it
need not call `super`.

## Errors and not-found

- A lazy page or async field throwing a Promise suspends into `fallback`.
- A rejected lazy import or async factory field (`set(() => ...)`) is an error -
  handle it with `Component.catch` on a Route subclass or an ancestor boundary.
- A structural miss reaches the nearest `none` Route.
- A guard returning `null` force-404s into that same scoped fallback.

For a section-specific not-found page, put the resource leaf inside a parent
Route with a `none` child.

## Test the owner of the behavior

Use a headless Router for matching, relative navigation, params, query state,
guards, `none` branches, and memory history. Use BrowserRouter only when the
assertion depends on `window.location`, `window.history`, Back/Forward, external
History calls, or address timing.

For suspended navigation, assert all three stages:

1. after navigation begins: outgoing screen remains, `navigating` is true;
2. while pending: the target has not committed to page/history;
3. after resolution: target screen and history agree, `navigating` is false.

When work can overlap, add a reverse-settlement case: start A, start B, resolve
B, then A - A must not change state, history, or status.

`go()` returns `void` - observe rendered output and `navigating`; do not
await it as a completion signal.

## Host and URL boundary

Supported location state: pathname, one string value per query key (repeated
keys collapse to the last), and an opaque fragment string. URL changes
reconcile the same reactive Map instance. Fragment state stays percent-encoded
and triggers no automatic scrolling or focus.

Not supported by the public contract:

- automatic scroll-to-anchor;
- basename/subpath mounting;
- arbitrary `history.state`;
- scroll restoration or automatic scroll-to-top;
- navigation blocking;
- external URL routing - `Link` leaves scheme-bearing and protocol-relative
  targets as browser-owned anchors, not routed through the SPA;
- typed/structured query schemas;
- router-owned loading, mutation, prefetch, cache, or revalidation;
- request-path SSR, redirects, loader serialization, or hydration.

Do not simulate these by relying on current normalization accidents - use the
host/framework router until the feature lands.

On React Native use Router directly. BrowserRouter binds to nothing without `window`;
Link and NavLinks render DOM elements, so native buttons call `go` instead.

## Accessibility ownership

Link emits a real anchor and preserves modifier/middle clicks. Active-link
subclasses should set `aria-current="page"`. Applications own document title,
focus placement, announcements, and scroll behavior after navigation - the
router does not automate them.
