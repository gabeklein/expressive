# Explicit routes (`feat/explicit-routes`)

Trunk for reworking `@expressive/dev`'s file routing. Lands on `main` as one breaking `minor` once
every phase below is in. Does not land on `main` itself.

## Goals

- Nothing becomes a route or endpoint by accident; no ceremonial files or `_` folders.
- Not all-or-nothing: the file tree marks coarse, splittable, prerenderable blocks; a route may route
  its own subtree in code.
- File routes and routes in code cooperate.
- One meaning per symbol across `app/` and `api/`.
- Little build-time source analysis: list directories and run modules, parse as little as possible.

## Rule

`(name)` has an address. `index` is a folder's own module. Everything else is plain code.

- A plain file is never a route or a call. A plain folder is never routed; a `(x)` under one fails
  ("unreachable route"). `(x).tsx` beside `(x)/` fails - a folder route lives in `(x)/index.tsx` -
  unless the leaf has a required param: list and detail, `(x).tsx` with `{ id: "" }` serves
  `/x/:id` inside `(x)/index.tsx`'s route.
- `_` is reserved in app/: any file or folder starting with one `_`, in parentheses too (`(_x)`),
  fails, so it can take a meaning
  later (server-private modules) without changing what an existing file does. In api/ it means
  nothing. This reverses the earlier move from `(name)` to plain names - the migration messages in
  `names.ts` flip.

## app/

- `app/index.tsx`'s `default` is the root route. `(name).tsx` is a leaf, `(name)/index.tsx` a folder
  route whose folder holds its children.
- Only `default` counts: a function component or a `Component` class is a leaf page;
  `class X extends Route` is the route and the level's state. Named route exports (`Page`, `Layout`, `Loading`, `Catch`, `Params`,
  `label`, `paths`, root `Router`) go.
- Members, reusing existing surface where it exists:
  - `render()` - the level's frame; `this.children` (router's protected getter) is the matched child
    route, or the level's own content at its bare path.
  - `params = { id: "" }` - instance field, the only new reserved member. Same value grammar as
    `Params` today (`""`/`0` required, other values defaults, `[] as string[]` rest, last).
  - `label` (router `Route`), `fallback` and `catch()` (`Component`).
  - `static paths()` - prerendering, moved off the named export.
- Params at generation: dev imports each route module in a server environment of the dev server, so
  the app's config (plugins, `define`, mode) applies and an edit re-runs only what it changed; a
  build loads `vite.config.ts` with the plugins a build applies, less the host's own and their
  build-end hooks, and `.env` defined into `import.meta.env`. It constructs a sample (`new X()`), reads `params` and `label`, releases it (`set(null)`),
  and emits exact patterns - no source parsing. Route modules must load without browser globals
  (already required for prerendering). In the browser dev builds the route with `X.new({ params })`.
  Constructor args apply after fields and before `new()`, so `new()` and `set()` factories see the
  filled values (verified on mvc 0.100). A plain initialiser reading `this.params` sees the default.
- Matching stays the router's, on the emitted patterns; route modules stay lazy chunks.
- A function or a `Component` class (mvc's `Component`, `Form` and the like used directly) as a
  module's default export is a leaf page, or on a folder `index` the frame, given `children` - no params, never sampled.
  Only a class extending `Route` from `@expressive/dev` is sampled for `params` and `label`; any
  other class or value fails. Generation tells a `Component` class by importing `@expressive/mvc`
  through the same module runner, so it is the app's copy.
- In development, a function frame or a Route's `Layout` that ignores its `children` while a file
  route below matches warns once per function or class. `children` reaches the frame through a
  getter; a frame that read it, even to show it sometimes, never warns. Otherwise the check - once
  the frame has returned (a `Layout`) or committed (a function frame, through a sibling that commits
  with it), and on each navigation from then on - asks whether the generated `<Route as={Load}>` of
  the file route the path reaches is mounted, as a placement mounts it. Not at the frame's own path,
  under an overridden `render()`, after a route's `catch()` ran in that render, on the server or in
  production builds, which drop the check.
- A Route's render is protected subcomponents, bound to the Route like any mvc PascalCase method:
  - `Layout({ children })` - a frame only; `children` is the outlet, whatever the Route resolved
    to: its `Index`, the matched file child, or its `Default`. Placements and pathless groups stay
    in `Layout`.
  - `Index()` - the Route's own path (`<Route as={this.Index} />` after the file routes, or the
    whole page on a leaf Route).
  - `Default({ path })` - the not-found view. The base one throws `NotFound`; dev's `catch()` takes
    `NotFound` with an overridden `Default` (an own `Default` below `Route.prototype`) and shows it
    inside the Route's `Layout`, else passes it up. The nearest override shows for an unmatched
    path, an unmatched subpath or a `NotFound` thrown below; with none, the root's plain 404.
    `path` is the unmatched rest below the Route, so `Default` can redirect old addresses.
  - `Fallback()` - a boundary inside `Layout`, and the Route's own `fallback` unless that is set.
  - `Catch({ error })` - any other error, in place of the Route, `Redirect`s followed first. No
    `retry`: it ends when the path changes or the Route resets.
  With none of `Layout`, `Index` and `Fallback`, the Route renders as router's `Route` does. The
  orchestration lives in dev's `Route#render()` and its setup, nowhere in generation.
- `reset()` is public; by default it destroys the Route (`this.set(null)`) and dev's loader,
  which watches the instance it built, bumps its key while the path still matches - a fresh
  instance, `new()` and required factories again, the subtree remounted. Only a destroy through
  `reset()` rebuilds: a Route destroyed by an error (an async `new()` rejecting) or by a plain
  `set(null)` would otherwise rebuild in a loop. Overriding `reset()` can work first and call
  `super.reset()`, or refresh in place.
- Code routes (`<Route to … as>`, or `to` with content) are only for an overridden `render()`. The
  placement walk warns once per class and place in development of a code route in `Layout`,
  `Index` or `Default`. The server never sees code routes; a cold load of one gets the app with a
  404 status and the app routes it.
- A member beats its hook: a declared `catch()` leaves `Default` and `Catch` unused; a `fallback`
  other than the default covers the Route's own data in place of `Fallback`, which still frames
  `Layout`'s content.
- Named route exports name their replacement: `Page` → `protected Index()`, `Layout` →
  `protected Layout()`, `Loading` → `protected Fallback()`, `Catch` → `protected Catch()`.
- Placement: inside `render()`, `<Route to="name" />` without `as` mounts the file child `name` at
  that spot (inside whatever wraps it); unplaced file children render in `this.children`. Gives
  shared and skipped frames without folder syntax. Labels ride the placement (`label` prop).
  - Done at runtime, no generation change: placed file children are file routes already, so their
    patterns are real. dev reads placements from the JSX `Layout` (wrapped on each instance, still
    a subcomponent) or `render()` returns, walking elements and pathless routes but not into a
    component's own render. Each placement becomes a pathless `Route` holding the file child's
    generated elements; those elements leave `children`. The pathless route carries the `label`,
    so it is the placed route's `parent` (breadcrumbs). A pathless group around placements is
    wrapped in a bare `Route` of its own, so it never contends with the file routes' index for the
    Route's slot.
  - Generation passes each folder Route its file children's names; an unknown name throws in the
    browser, naming them. A default-param Route's bare variant has none of its children, so a
    placement there renders nothing.
- `Default` has no server effect. Each generated folder ends in a `<Route none>` claim: `lost`
  (throws a plain `NotFound`) where the Route overrides `Default`, on a leaf too, else `missing`
  (an unmatched `NotFound`). A `none` route matches only when nothing else under its parent did,
  code routes rendered there included, and is exempt from slot arbitration - so groups without
  `as` and code routes (`<Route to="*">` included) never lose to it. Router's `within` now matches
  the scope base as a pattern, so a `none` claims below a param segment. The thrown `NotFound`
  climbs Route `catch()`es to the nearest overridden `Default`, else the root's 404. A rest param
  keeps its `<Route to="*" as={Bare} />` (dev drops it from what renders; `Index` takes the rest).
  In-app redirects treat `missing` as unserved and load in full.
- Generation stubs stylesheets as it stubs `api/`, in dev's routes environment and the build's
  `runnerImport` alike. A load error names browser globals only when one caused it.
- A route's `fallback`/`catch()` cover its data, guards and children - not its own code load; the
  parent's cover that. Every route module but the root is a lazy chunk.
- `catch()` keeps `Component`'s contract: set `this.fallback`, return a promise to hold it until it
  settles (then content renders again); returning nothing holds it until the path changes or a hot
  update. Router's `Route#catch` return type widened to `Promise<void> | void` to allow that.
- Guards and data: `new()` throwing, or a required field (`set(fn, true)`) read in `render()` - that
  holds navigation and suspends. An async `new()` holds nothing (mvc), its rejection reaches the
  `catch()` above.
- Hot reload: `render()`/method edits keep the instance, a `new()` edit rebuilds it; a field or
  `params` edit reloads the page (class shape change in dom's hot plugin, and a changed tree).
  A hot update ends a shown `catch()` or `Catch` (rebuilding the Route), but a shown `Default`
  stays and takes the edit, keeping the Route's state.

## Server and prerendering

- Paths are files: page patterns come only from route modules and their `params`, so every other
  path keeps a real 404 status. A navigation there still gets the app shell, which renders the
  nearest `Default` or a code route. A rest param (`params = { path: [] as string[] }`) serves the
  paths below it, read as the remainder. `Default` and `catch()` claim nothing.
- Prerendering renders every page with no required or rest param above it, plus the paths each
  route class's `static paths()` lists below one; a listed path no route matches warns.

## api/

- `(name).ts` is an HTTP route: verbs or a `default` handler. The only modules in the URL tree.
- `index.ts` in any `api/` folder gates everything below it (routes and calls), scoped by folder.
  Gates only guard - a handler that answers belongs in a `(name)` module. A gate or route exports
  anything beside what it serves (a gate's authorization helpers, for other server modules to
  import); none of it is served, and the client imports only its types.
- Calls: plain modules under `api/` that client code imports. Only imported names become endpoints;
  importing a non-call (not an async function, `Error` class or type) fails the build. Call URLs stay
  path-derived (`/api/admin/desk/list`) but aren't matched as routes. Client imports keep plain paths.
- Done as follows. Modules have a kind - `gate`, `route` or `call` (a plain module) - in place of
  `index`. The URL tree holds gates and routes only; a plain module's path 404s. A route, its calls
  and its folder's gate share a path (`(desk).ts`, `desk.ts`, `desk/index.ts`), and the gate guards
  both. A plain module is code and exports anything; only verbs there fail (they'd never be
  served). The call rules apply to what client code imports: as the plugin transforms a client
  module it reads its imports, and an imported name that isn't an async function or `Error` class
  fails, as does an imported call under a `Params` folder, one named like a route in its folder, or
  an imported error class a gate or route on its path exports too. Dev serves only the calls some
  transformed client module imports (a call nothing has imported yet 404s); the build keeps only the
  calls the client bundle renders (`renderedExports`), and the server bundle imports only those names
  from a plain module - one nothing reaches isn't bundled at all. A namespace import, `export *` or dynamic
  `import()` takes every call. Gates and routes may export `Error` classes; the client may import only
  types from them. `_` means nothing in api/ either. Old names fail per entry; the one-message
  migration list (and app/'s failing on api/'s old names) is gone.

## Phases

1. Scan: `(name)`/`index` opt-in for `app/` routes only (`api/` in phase 5), plain = code, error
   rules, names.ts migration flipped for `app/`. Runtime unchanged (named exports still read); the
   leaf-beside-folder rule stays until phase 2. Example app migrated.
2. Route classes: `default`-only, `params` via sample + constructor args, `render()`/`children`,
   `fallback`/`catch()`, `static paths()`; params and labels read from sample instances at
   generation; drop `Params`/`label` source parsing.
3. Placement: `<Route to>` without `as` mounts a file child.
4. Server: patterns only from route modules and their params, a rest param read as the remainder;
   prerender paths from `static paths()`.
5. api: `(name)` HTTP routes, folder gates by module folder, calls per imported name.
6. Docs (skill, website), example app, hot-probe dev cases, changeset.

All six phases are done: see the notes under app/, Server and prerendering, and api/. Phase 6
rewrote the dev README, added the house-style line to SKILL.md and the README, and added the
changesets (`@expressive/dev` minor, breaking; `@expressive/router` patch). The website has no dev
pages to update.

## Open

- Dev's imported-call registry only grows with transforms: a client module that drops an import
  stops opening it once it is transformed again, but a deleted module's imports stay open until
  the dev server restarts. The stub of a plain module still lists all its calls in dev; only the
  endpoints are filtered.

- api/ `(x)/` folders fail ("the route is `(x).ts` beside it, and `x/` holds its helpers and its
  gate"). Chosen conservatively; the alternative is `(x)/` as a routed folder like app/'s. Review.
- api/ has no route at `/api` itself: `api/index.ts` only gates and `(index).ts` fails.
- The README's migration table is headed 0.7 → 0.8, assuming the minor bump the changeset makes.
- Root `Router` subclass: dropped in phase 2 (a named `Router` export fails generation). Revisit if
  an app needs `navigate()` overrides.
- Typed placement (`to` checked against file children) vs plain strings.
- NavLinks don't list placements: they walk the declared route tree, and placements live in a
  Route's rendered JSX. Breadcrumbs work through the placement's `label`.
- The hooks may belong on router's `Route` - dev's `Route#render()` holds the whole orchestration so
  it can move up as is.
- An unfollowable `Redirect` (a chain, a bad protocol) still reaches `Catch`, as it reaches
  `catch()`.
