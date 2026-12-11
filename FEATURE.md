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

- A plain file is never a route or a call. A plain folder is never scanned; a `(x)` under one fails
  ("unreachable route"). `(x).tsx` beside `(x)/` fails - a folder route lives in `(x)/index.tsx`.
- `_` has no meaning. This reverses the earlier move from `(name)` to plain names - the
  migration messages in `names.ts` flip.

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
- Params at generation: dev imports each route module through Vite's module runner (as prerendering
  does), constructs a sample (`new X()`), reads `params` and `label`, releases it (`set(null)`),
  and emits exact patterns - no source parsing. Route modules must load without browser globals
  (already required for prerendering). In the browser dev builds the route with `X.new({ params })`.
  Constructor args apply after fields and before `new()`, so `new()` and `set()` factories see the
  filled values (verified on mvc 0.100). A plain initialiser reading `this.params` sees the default.
- Matching stays the router's, on the emitted patterns; route modules stay lazy chunks.
- A function or `Component` class `default` (mvc's `Component`, `Form` and the like used directly)
  is a leaf page, or on a folder `index` the frame, given `children` - no params, never sampled.
  Only a class extending `Route` from `@expressive/dev` is sampled for `params` and `label`; any
  other class or value fails. Generation tells a `Component` class by importing `@expressive/mvc`
  through the same module runner, so it is the app's copy. At a route's bare path `this.children` is
  empty; a page there is a code route in `render()` (`<Route as={Overview} />`).
- Placement: inside `render()`, `<Route to="name" />` without `as` mounts the file child `name` at
  that spot (inside whatever wraps it); unplaced file children render in `this.children`. Gives
  shared and skipped frames without folder syntax. Labels ride the placement (`label` prop).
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

## Server and prerendering

- Page patterns come from the generated params, so unknown paths keep real 404s. A rest param
  (`params = { path: [] as string[] }`) claims the subtree: an SPA from that segment, its code
  routes rendering any 404.
- Prerendering reads `static paths()` from the loaded route classes.

## api/

- `(name).ts` is an HTTP route: verbs or a `default` handler. The only modules in the URL tree.
- `index.ts` in any `api/` folder gates everything below it (routes and calls), scoped by folder.
  Gates only guard - a handler that answers belongs in a `(name)` module.
- Calls: plain modules under `api/` that client code imports. Only imported names become endpoints;
  importing a non-call (not an async function, `Error` class or type) fails the build. Call URLs stay
  path-derived (`/api/admin/desk/list`) but aren't matched as routes. Client imports keep plain paths.

## Phases

1. Scan: `(name)`/`index` opt-in for `app/` routes only (`api/` in phase 5), plain = code, error
   rules, names.ts migration flipped for `app/`. Runtime unchanged (named exports still read); the
   leaf-beside-folder rule stays until phase 2. Example app migrated.
2. Route classes: `default`-only, `params` via sample + constructor args, `render()`/`children`,
   `fallback`/`catch()`, `static paths()`; params and labels read from sample instances at
   generation; drop `Params`/`label` source parsing.
3. Placement: `<Route to>` without `as` mounts a file child.
4. Server: patterns and prerender paths from the generated params; rest params claim subtrees.
5. api: `(name)` HTTP routes, folder gates by module folder, calls per imported name.
6. Docs (skill, website), example app, hot-probe dev cases, changeset.

## Open

- Root `Router` subclass: dropped in phase 2 (a named `Router` export fails generation). Revisit if
  an app needs `navigate()` overrides.
- Typed placement (`to` checked against file children) vs plain strings.
- Leaf beside folder: the Rule above fails `(x).tsx` beside `(x)/`, but phase 2 kept phase 1's
  list/detail exception (a leaf with a required param nests under the folder's index). Decide
  whether it goes.
- A function index `default` that never renders `children` hides every route below it, silently -
  the source-analysis warning went with the named exports.
