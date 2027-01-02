# What is built in

What an app would otherwise install, configure or write by hand, and the API that does it here. Every layer is a separate package and every entry names its limit where it has one. How the layers fit: [stack.md](/llm/stack.md). A whole app: [one-shot.md](/llm/one-shot.md). Against specific alternatives: [comparisons.md](/llm/comparisons.md).

| Instead of adding | Here |
| --- | --- |
| A state library, selectors, context wiring | `Model`, `Component`, `get()` - `mvc` |
| Suspense and error-boundary plumbing | `set(async)`, `fallback`, `catch` - `mvc` |
| React, CSS modules or a utility-class build | `render()`, `style()` - `dom` |
| A router and its guards | `Route`, `Link`, a live `query` - `url` |
| An app framework, a bundler config, an image pipeline | `expressive dev`, `expressive dev build` - `web` |
| Endpoints, a client, shared request types | `import` the server function - `rpc`, in `web` |
| An ORM, its schema file and a row cache | `Type`, `Query`, `sync()` - `sql`, `postgres` |
| A job queue for in-process work, retry and undo code | `Steps` - `steps` |
| A docs theme, an email renderer | `mdx`, `email` |
| An argv parser, `dotenv`, its type declarations | `cli`, `env` |
| A state devtool | `inspect` |

## State and components

- **Observable classes** - `Model.new()` activates a class whose field writes notify readers; plain `new Model()` does not activate it. (`mvc`)
- **Computed values** - A `Model` getter is recalculated from the fields it reads and notifies dependents when its result changes. (`mvc`)
- **Tracked effects** - `get(effect)` reruns after a batch of writes to fields read through its tracking proxy; reads inside called methods are not tracked. (`mvc`)
- **Stateful views** - `Component` joins fields, methods, props, `render()`, and teardown in one instance usable by a rendering host. (`mvc`)
- **Hierarchical context** - `Model.get()` resolves an upstream instance while `<Component for={Model}>` can provide one to descendants. (`mvc`, `react`)
- **Optional context** - `get(Model, false)` returns an optional upstream dependency without making every consumer pass a prop. (`mvc`)
- **Downstream lookup** - `get(Child, true)` is a live list of the matching instances below, so a parent coordinates children that never register themselves. (`mvc`)
- **Reactive lists** - `has()` owns an ordered collection and updates readers when members are added, removed, or reordered. (`mvc`)
- **Owned object pools** - `has(Row)` creates child Models for per-item state and releases them with their owner. (`mvc`)
- **Reactive keyed state** - `map()` exposes a Map whose key reads and iteration subscribe independently. (`mvc`)
- **Field instructions** - `def()` lets a class define custom property behavior through the same field installation path. (`mvc`)
- **Mutable refs** - `ref()` holds `.current` or accepts a callback with cleanup for host element references. (`mvc`)
- **Lifecycle cleanup** - `new()` may return a cleanup callback, and `destroy()` releases owned state and effects. (`mvc`)

Skills: [state](/llm/expressive-mvc/state/state.md), [components](/llm/expressive-mvc/component.md), [collections](/llm/expressive-mvc/field/has.md), [React context](/llm/expressive-react/react.md).

## Async data

- **Pending fields** - `set()` can leave a required field pending until assignment, suspending a renderer that reads it. (`mvc`)
- **Lazy async fields** - `set(() => promise)` starts its factory on demand and exposes the resolved value through the field. (`mvc`)
- **Field validation** - `set(defaultValue, callback)` can reject an assignment before its value is stored or readers are notified. (`mvc`)
- **Async view fallback** - A `Component`'s `fallback` shows while its content suspends; the instance is kept. (`mvc`, `dom`)
- **Error boundaries** - `Component.catch(error)` handles errors from its render subtree and can render a recovery view. (`mvc`, `dom`)
- **Presentation transitions** - `pending(work)` marks writes non-urgent: the current screen stays until the next is ready, and the promise resolves once every reader has it. (`mvc`, `dom`)
- **Awaitable state** - `Model.set()` returns the pending update batch, so callers can await its dispatch. (`mvc`)

Skills: [set fields](/llm/expressive-mvc/field/set.md), [component boundaries](/llm/expressive-mvc/component.md), [DOM loading](/llm/expressive-dom/SKILL.md).

## Rendering and styling

- **React subscriptions** - `Model.get()` in a React view subscribes to fields the view reads and updates it when those fields change. (`react`)
- **Preact host** - `@expressive/react/compat` runs Component views with Preact's compatible renderer. (`react`)
- **React streaming context** - `Context.get(root)` retains a provider through a suspending React server stream; the caller must pop the context after completion. (`react`)
- **DOM host** - `render()` mounts Component and function views directly in a browser without React. (`dom`)
- **Server markup** - `renderToString()` produces DOM-host HTML and `hydrate()` adopts that markup in the browser. (`dom`)
- **Head management** - DOM rendering hoists `<title>`, `<meta>`, and `<link>` from nested components into the document head. (`dom`)
- **Scoped CSS maps** - `style(Component, map)` attaches typed selectors, descendant rules, conditions, and variables to component output. (`jsx`, `dom`)
- **Styled React JSX** - `@expressive/react/jsx-runtime` applies `style()` maps in React 19 web rendering. (`react`)
- **Custom render hosts** - `@expressive/jsx` exposes `render(node, container, host)` and a host contract for mounting, patching, and hydration. (`jsx`)

Skills: [React](/llm/expressive-react/react.md), [DOM rendering](/llm/expressive-dom/SKILL.md), [DOM styles](/llm/expressive-dom/styles.md), [host contract](/llm/expressive-jsx/SKILL.md).

## Routing

- **Memory router** - `Router` maintains a reactive path, query, hash, and history without browser globals. (`url`)
- **Browser history** - `BrowserRouter` synchronizes those values with `window.location` and the History API. (`url`)
- **Nested matches** - `<Route to=...>` matches a URL segment within its parent and exposes decoded named captures through `match`. (`url`)
- **Scoped not-found** - `<Route none>` renders when no sibling matches within its route scope. (`url`)
- **Entry guards** - `Route.redirect` can allow, redirect, or cede a match before its page renders. (`url`)
- **Settled navigation** - `Route.go()` keeps the outgoing screen until a suspending destination is ready during in-app navigation. (`url`)
- **Reactive query** - `Router.query` is a mutable string map serialized into the URL; repeated keys collapse to the last value. (`url`)
- **Navigation links** - `Link` resolves a destination relative to the nearest Route and exposes active-match state. (`url`)
- **Encoded parameters** - `Route.go({ id })` encodes a named segment when navigating and `match` decodes it on arrival; literal paths and catch-alls retain their form. (`url`)
- **Generated navigation** - `NavLinks` renders labeled child routes as a nested list, omitting parameter and catch-all routes. (`url`)

Skills: [router](/llm/expressive-url/SKILL.md), [production behavior](/llm/expressive-url/production.md).

## Pages and builds

- **File routes** - `app/` route files become pages, with parenthesized folders defining route levels. (`web`)
- **Route layouts** - `Route.Frame({ children })` wraps the matched page at its level and can supply persistent section chrome. (`web`)
- **Route hooks** - `Index`, `Default`, `Fallback`, and `Catch` provide a page, scoped 404, pending UI, and error UI at a route level. (`web`)
- **Typed path defaults** - A `[name]` Route field gives a parameter its type and optional bare-path default; changing the value rebuilds that Route. (`web`)
- **Ordered pages** - A Route's `pages` list orders its known children and can hide one at runtime, but cannot add an unlisted page. (`web`)
- **Static generation** - `expressive dev build` prerenders pages without request-time data and uses `static paths()` for parameter routes. (`web`)
- **Document shell** - A root `Frame` can render `<html>` and `<head>` while the build supplies charset, viewport, and entry script. (`web`)
- **Local images** - The web build adds dimensions and lazy loading to relative `<img>` files; responsive WebP copies require optional `sharp`. (`web`)
- **Server targets** - `config({ target: "node" | "fetch" })` builds a Node server entry or a fetch handler; pages still prerender or run in the browser. (`dev`)
- **Production server** - The built Node entry reads `PORT` and gives open requests five seconds on `SIGTERM`; a `server.ts` replaces it. (`dev`)
- **Document scripts** - A relative `<script src>` in the document head is bundled separately and can run before first paint. (`web`)

Skills: [web](/llm/expressive-web/SKILL.md), [routes](/llm/expressive-web/routes.md), [document](/llm/expressive-web/document.md).

## Server calls and gates

- **Imported calls** - An `async` export from `api/` becomes a typed browser stub while its body stays on the server; arguments need runtime validation. (`dev`, `rpc`)
- **Extended JSON values** - RPC encodes `Date`, `BigInt`, `Map`, `Set`, bytes, and array `undefined` across a call. (`rpc`)
- **Typed errors** - An exported `Error` subclass thrown by a call is rebuilt on the client so `instanceof` works. (`rpc`)
- **HTTP routes** - `api/(name).ts` exports method handlers whose returned Response, object, string, or empty value becomes an HTTP reply. (`dev`)
- **Folder gates** - An `api/` folder's `index.ts` gate runs before routes and calls below it, including unmatched paths. (`dev`)
- **Request context** - `Current.get()` exposes the Request, URL, parameters, headers, and response helpers for a route or call. (`rpc`)
- **Cookie fields** - A `Cookies` subclass reads request cookies through fields and `set()` writes response cookies. (`rpc`)
- **Request-scoped Models** - A Model created by a gate is available through context below it and released when that request ends. (`rpc`)
- **Server middleware** - `handle({ request, next, settle })` can wrap or rewrite a request and wait for streamed replies and background work. (`dev`)
- **Streamed replies** - A returned `Response` body is consumed while the request database session remains open. (`rpc`)
- **Page-local server modules** - `app/` `_name.ts` exports calls under their page path and can gate them with its default export. (`web`)

Skills: [RPC](/llm/expressive-rpc/SKILL.md), [gates](/llm/expressive-rpc/gates.md), [API routes](/llm/expressive-web/api.md), [page modules](/llm/expressive-web/server-modules.md).

## Database

- **Model entities** - `Type` defines persisted columns as fields on a Model, with instances updated after database writes. (`orm`)
- **Column constraints** - `str()`, `num()`, `bool()`, `date()`, and `json()` convert values and enforce configured bounds on writes. (`orm`, `sql`)
- **Relationships** - `one()` and `many()` connect entity classes, with related lists loadable and writable through their owner. (`orm`)
- **Query builder** - `Query` composes filtering, joins, grouping, ordering, limits, and projections through class fields. (`orm`)
- **Memory driver** - `Memory` runs entities and queries without a SQL server; it does not enforce SQL foreign keys. (`orm`)
- **SQLite connection** - `SQLiteConnection.new()` binds entity classes to a SQLite file or in-memory database and syncs missing schema. (`sql`)
- **Postgres connection** - `PGConnection.new()` accepts a connection string, pool configuration, or pool. (`postgres`)
- **Embedded Postgres** - `PGLiteConnection.new()` runs the same entity contract in PGlite, optionally persisted to a directory. (`postgres`)
- **Schema planning** - `plan()` reports sync steps and problems without applying them; `sync(false)` verifies only. (`sql`, `postgres`)
- **Unique schema sync** - `sync()` adds a missing unique constraint to an existing SQLite or Postgres column and reports duplicate rows first. (`sql`, `postgres`)
- **SQLite rebuild checks** - Forced `sync(true, true)` preserves undeclared constraints it can parse and refuses unsupported clauses. (`sql`)
- **SQLite migrations** - `sqlite(file, { migrations, seed })` applies ordered `.sql` migrations before using the database. (`sql`)
- **Bound raw SQL** - `db.raw` executes tagged SQL fragments with values bound as parameters when `Query` cannot express a statement. (`sql`)
- **Transactions** - `db.transaction(fn)` runs its statements in one session, committing or rolling back together. (`sql`, `postgres`)
- **Remote entities** - An imported `Type` can `load`, `one`, `insert`, `set`, and `delete` from a page under class read and write rules. (`orm`)
- **Row access rules** - Static `read()` and `write()` can return a list of row filters; no rules means the class is not served remotely. (`orm`)
- **Live Postgres rows** - Loaded entities on the server follow changes made by any client, over `LISTEN`/`NOTIFY`; browsers receive no push. (`postgres`)

Skills: [entities](/llm/expressive-orm/SKILL.md), [SQL](/llm/expressive-sql/SKILL.md), [Postgres](/llm/expressive-postgres/SKILL.md).

## Multi-step work

- **Runnable plans** - `Steps.run()` schedules method calls through `this.then()`, with `await this` marking the plan's settle point. (`steps`)
- **Parallel groups** - `this.then(this.a(), this.b())` runs scheduled siblings concurrently and joins their completion. (`steps`)
- **Mapped work** - `this.then(items, this.step)` schedules one step per item. (`steps`)
- **Concurrency gates** - `then.only(n)` limits work scheduled by a step, with a live Model field allowed as the limit. (`steps`)
- **Waits and races** - `this.then({ sec })` waits for a duration while `this.then(this.approve, this.deny)` waits for a called step. (`steps`)
- **Catch and retry** - `then.on({ catch })` handles subtree failure and `then.retry()` replays the failed step under the handler's policy. (`steps`)
- **Rollback hooks** - `then.on({ reset, abort, close })` runs compensation and cleanup as a branch unwinds; external writes need explicit compensation. (`steps`)
- **Parallel rollback** - `then.on({ reset })` removes a failed branch's field writes without discarding a surviving sibling's writes. (`steps`)
- **Cancellation** - `then.abort()` after `then.stop()` still unwinds a settling run; neither persists work across restart. (`steps`)

Skills: [steps](/llm/expressive-steps/SKILL.md).

## Content and email

- **MDX pages** - The `mdx()` Vite plugin turns `.mdx` files into web routes with frontmatter metadata. (`mdx`)
- **Page components** - An `Mdx` section supplies markdown element replacements and named components to its pages. (`mdx`)
- **Reading layout** - `Prose` supplies article styles, tabs, cards, callouts, steps, and highlighted code blocks. (`mdx`)
- **Docs navigation** - `Docs` builds a sidebar, contents list, previous and next links, and theme control from section pages. (`mdx`)
- **Docs search** - `Search` indexes heading-level passages from bundled pages and opens with a keyboard shortcut; rendered component text is excluded. (`mdx`)
- **Email parts** - `render()` turns supported email JSX into inlined HTML and a plain-text part; the app supplies delivery. (`email`)
- **Email layout** - `Email`, `Container`, `Heading`, `Text`, `Link`, and `Button` provide document and content primitives. (`email`)
- **Table lowering** - Email rendering lowers supported flex and grid layouts to tables; unsupported CSS throws. (`email`)

Skills: [MDX](/llm/expressive-mdx/SKILL.md), [email](/llm/expressive-email/SKILL.md).

## Commands and configuration

- **Class commands** - `command(Type)` maps argv to typed Model fields, activates the instance, then runs `run()`. (`cli`)
- **Nested commands** - `cmd()` routes a subcommand to a class, lazy module, inline handler, or another package. (`cli`)
- **Shared executable** - `main()` lets packages contribute commands to one bin and resolves the nearest installed command copy. (`cli`)
- **Environment reads** - `env.KEY` reads process values over Vite-style `.env` files without copying them into `process.env`. (`env`)
- **Browser environment** - `env()` in a Vite config exposes only prefixed public keys to the client. (`env`)
- **Generated declarations** - `expressive env` writes `env.d.ts` from environment keys and `.env.example` comments; values still need validation. (`env`)
- **Secret input** - `expressive env write KEY` reads a value from stdin instead of putting it in argv. (`env`)

Skills: [CLI](/llm/expressive-cli/SKILL.md), [environment](/llm/expressive-env/SKILL.md).

## Hot reload and debugging

- **Class patching** - `@expressive/dom/vite` and `@expressive/react/vite` patch compatible class methods on live instances during edits. (`dom`, `react`)
- **Server Model retention** - The dev module runner keeps eligible top-level Models across method edits; field or dependency changes can replace them. (`dev`)
- **Instance inspection** - `inspect` addresses live Models by owner path and can read fields or call methods. (`inspect`)
- **Change journal** - `journal.frames()` records field writes and `downstream()` follows their causal effects within a bounded history. (`inspect`)
- **Orphan detection** - `orphans()` identifies live instances no longer reachable through an owner tree. (`inspect`)

Skills: [dev server](/llm/expressive-dev/SKILL.md), [inspector](/llm/expressive-inspect/SKILL.md).

## For coding agents

- **Installed guidance** - Each package includes a versioned `skills/expressive-<pkg>/SKILL.md` alongside its code. (`mvc`)
- **Remote inspection** - The development inspector relay accepts structured read and action requests for a running page; it has no authentication. (`inspect`)
- **Settled actions** - `inspect.act()` waits for resulting changes to settle and can record a bounded journal window. (`inspect`)
- **CLI test seam** - `command(Type)` returns an argv runner whose exit code can be asserted without launching a shell. (`cli`)

Skills: [start here](/llm/expressive-mvc/SKILL.md), [inspector](/llm/expressive-inspect/SKILL.md), [CLI](/llm/expressive-cli/SKILL.md).
