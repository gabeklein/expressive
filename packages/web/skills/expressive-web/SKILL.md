---
name: expressive-web
description: Web apps on Expressive (@expressive/web) - pages from files, server functions and database classes imported straight into pages, api/ routes, gates, prerendering, images and the HTML document, with expressive dev and dev build over Vite. Use when starting or working in an @expressive/web app - layout, route modules, params, api/ routes, calls and gates, static builds, Node, Bun or Workers deploys, commands.
---

# @expressive/web

`expressive dev` and `expressive dev build` over Vite, rendering with `@expressive/dom`, routing with `@expressive/url` from a generated tree, `@expressive/inspect` on the dev server, server calls through `@expressive/rpc`. Import all of it from `@expressive/web`; the packages below it need no install. For `api/` with no pages ever, install `@expressive/dev` instead.

```bash
npm install @expressive/web @expressive/mvc
```

- A page imports an async function from `api/` and calls it - no endpoint or client to write ([api/ routes](#api-routes)). A `@expressive/sql` or `@expressive/postgres` entity imports the same way ([Remote classes](#remote-classes)).
- Pages needing nothing at request time are HTML files after a build ([Prerendering](#prerendering)). The rest render in the browser - there is no per-request server rendering.
- `.mdx` pages, docs sites and blogs: install `@expressive/mdx` (`expressive-mdx`).

tsconfig: `"jsxImportSource": "@expressive/web"` - dom's runtime and its `Model` augmentation. `include` must list `api`, `index.ts`, `index.dev.ts` beside `app` - nothing imports them: `["app", "api", "index.ts", "index.dev.ts", "env.d.ts"]`. JSX source an app imports from another package, as in a monorepo, takes the same `jsxImportSource` in that package's tsconfig, and `web` and `mvc` as its peer and dev dependencies for types; it runs on the app's.

`@expressive/web` exports `config`, `env`, `Route`, `Router`, `Redirect`, `NotFound` and rpc's `HttpError` family, plus `Link` and `NavLinks` and `render`, `style`, `Css`, `Style`, `Portal`, `Fragment`, `createElement` and `JSX` from `expressive-dom`. `Model`, `Component` and instructions come from `@expressive/mvc`. The dev server's inspector is `expressive-inspect`. Per-symbol contracts are JSDoc on hover.

Style with `style()` from a `Css` pack (`expressive-dom/SKILL.md#component-appearance-rules`). Px lengths are numbers: `padding: [8, 16]`, `fontSize: 14`, `lineHeight: 20`, `border: [1, 'solid', '#ddd']`.

Under pnpm the skills of the packages below are not in the app's `node_modules/@expressive`: `expressive-dom` and `expressive-url` are at `$(realpath node_modules/@expressive/web)/../<pkg>/skills/`, `expressive-rpc` and `expressive-inspect` beside `realpath` of the `dev` there.

## Layout

```
app/                      file-based routes - frontend only; (name) routes, the rest is code
  index.tsx               /               default: the root route - see Route modules
  (about).tsx             /about          leaf
  (blog)/index.tsx        /blog           folder = scope; its index is the folder's route
  (post)/[slug].tsx       /post/:slug     a param - see Params
  (order)/index.tsx       /order          the list - a function, the folder's page alone
  (order)/(new).tsx       /order/new      a static name beats the param beside it
  (order)/[id]/index.tsx  /order/:id      the detail, framing the routes below it
  (order)/[id]/(log).tsx  /order/:id/log
  (docs)/[...rest].tsx    /docs/*         rest
  (admin)/_index.ts       POST /admin/<call>         folder's server module - see _ modules
  (admin)/_report.ts      POST /admin/report/<call>  named server module
  format.ts               -               plain - code, never a route
  ui/                     -               plain - code, never routed
app.tsx | src/app.tsx     single root component instead of app/ (default export); neither - api/ alone
api/                      optional server code under /api: HTTP routes, calls, folder gates - see api/ routes
index.ts                  optional server settings: export default config({ port, handle, target }) - see Settings
server.ts                 optional server entry over the built app, /fetch or /node (server.ts, below)
index.dev.ts              optional, dev only: index.ts's settings plus env() - see env and index.dev.ts
index.html                optional, instead of an `<html>` in the root `Frame` (#root and the entry script injected if missing)
vite.config.ts            optional, merged under the host's
.env, .env.*              optional - see Environment
```

- `*.test.*`, `*.spec.*`, `*.d.ts` - never routes.
- `api/` with no `app/` or `app.tsx`: a server alone - routes, gates, `handle`, `public/`; other paths 404, `dist/client` holds only `public/`'s files. No client imports a call, so none is served - write `(name).ts` routes. On the fetch target without `public/`, leave `assets` out of `wrangler.jsonc`.
- `app/`: `(name).tsx` is a route (a file type a plugin declares routes by its plain name - see Route modules), `(name)/` a routed folder with `index.tsx` as its own module; the segment is `name`. Plain files and folders are code - never routed. A script's name starting with one `_` is server code private to its folder - see `_` modules; `(_x)` fails generation; `__name` (`__snapshots__`, `__mocks__`) is left to tools. A `(name)` below a plain folder fails generation (unreachable).
- House style: a route module holds its own page or Route class, never a re-export; support files beside it import the route from `"."`.
- `app/`: a `(name)` leaf exports `default`, else generation fails. `(name).tsx` beside a `(name)/` folder that routes anything fails generation - the folder's page is its `index`. `[name]` and `[...name]` are params (see Params).
- `app/`: a param without a name (`[]`, `[...]`), one that isn't an identifier, one named for a prop the route owns (`[children]`, `[path]`, `[Index]`…), and `:x` or `*x` names fail generation. Until a `(name)` route exists, a plain file exporting `Page`, `Layout`, `Loading`, `Catch` or `Params` fails with its rename to `(name)`.
- `api/`: `(name).ts` is a route, any other file plain code whose client-imported async functions are calls, an `index.ts`'s `default` its folder's gate; folders are plain. `_` means nothing in `api/` either. `[name]` files and folders and `[...name].ts` are params, as in `app/`; a `(name)/` folder fails, naming `(name).ts` beside a plain `name/`, and so does a `[...name]/` folder.

## Route modules

A route module's default export is its route - the only export that counts; exporting a class there binds it to that place in the tree.

- A function, or a `Component` class from `@expressive/mvc` (a `Form` subclass included): a page - a leaf's, or on a folder's `index` the folder's own path alone. It never frames: the routes below its folder render without it, inside the nearest Route above - a list at `(order)/index.tsx` beside `(order)/[id]/` needs no Route to leave the detail alone. Params on its path arrive as props, each typed as the `[name]` module's Route declares it, else a string - `({ id }: { id: string })`; its state is its own.
- A class extending `Route` from `@expressive/web`: the route and its level's state - fields, `new()` and methods as on any Component; `X.get()` finds it below. Only a Route frames: its `Frame` wraps the routes below, its `Index` is its own path. To frame with a function, make it a Route's `Frame({ children })`. A Route with only fields is a state or gate level with no frame of its own.
- Anything else - a plain `Model` class, a class extending the `Route` of a second installed copy of `@expressive/url`, a non-function - fails generation. A leaf without a default export fails; an `index` without one passes its folder through.
- `Page`, `Layout`, `Loading`, `Catch`, `Params`, `label`, `paths` or `Router` exported by name fails generation, naming each replacement: `Index()`, `Frame()`, `Fallback()`, `Catch()`, a `[name]` folder or file, `label`, `static paths()` on the Route - a `params` field fails too, naming `[name]`; the root renders `Router` from `@expressive/web` - no custom one.

A Route's render is built from subcomponents, each bound to the Route - they read its fields, params included, and re-render when those change:

| Hook | Shows |
| --- | --- |
| `Frame({ children })` | Wraps what the level shows. `children` is what the Route resolved to: its `Index`, the matched file route below, or its `Default`. Absent: no frame. In development, a `Frame` that ignores `children` - never reads them, nor places the matched file route below - warns once per class - reading counts, so a `Frame` that shows them only sometimes should take `{ children }` in its signature. None warns at its own path or under an overridden `render()`. |
| `Index()` | The Route's own path - a leaf Route's whole page. Under a rest param, the paths below that no file route matches too. |
| `Default({ path })` | Inside `Frame`, where nothing below the Route matches - an unmatched path, or a `NotFound` thrown below. `path` is the unmatched rest. Not overridden: the `NotFound` goes up to the next Route's, ending at the root's plain 404. |
| `Fallback()` | Inside `Frame` while what it wraps suspends; in place of the Route while its own data does (as `fallback`, unless that is set). |
| `Catch({ error })` | Any other error from the Route or below, in place of the Route, until the path changes or `this.reset()`. `Redirect`s are followed before it sees them. |

`pages` on a folder's Route lists what it routes, in order, in place of its entries' names:

```tsx
// app/(docs)/index.tsx
export default class Docs extends Route {
  pages = ["setup", "guides", "[id]"];
}
```

- `"setup"` is `setup.tsx`, `(setup).tsx`, `setup/` or `(setup)/` - or a plugin's page, `setup.mdx`; a param is `"[id]"`. Plain names need no parentheses there; one that routes by its own name wins over a plain one beside it. A folder below follows its own index.
- Fails generation: a name with no page, one listed twice, `"index"` (shown without being listed), and an `.mdx` page, `(name)` or param left out. Other files left out are code.
- The list orders the routes over `meta.order`; params still match last.
- Generation reads the initial value - keep it constant there. Set it later to reorder pages or withhold them - a withheld page no longer matches: its URL is a 404, or a listed `[...rest]`'s. Its code still ships. A name not there at first is an error, raised as the change applies rather than from the assignment - no `catch()` sees it. `NavLinks` in the Route follows; one above it, at its next render.
- `index.json` in place of `index.tsx` labels and orders a folder without a class: `{ "label": "Guides", "meta": {}, "pages": ["b", "a"] }`, no other fields. It is no page - the folder's path is a 404, and `NavLinks` renders the folder through `Group`, not `Item` - unless an `index.mdx` is beside it.

A Vite plugin can make a file type it compiles into pages, declaring `api.expressiveRoutes` - `{ extensions, describe?(module) }`, `RouteType` from `@expressive/web/vite`. In a route folder each such file is a page by its plain name, `default` the page - for `.mdx`, `(docs)/guide.mdx` is `/docs/guide`; `[name]` is a param. A name in parentheses, or a page in a plain folder, fails generation. A `_name` is a partial - importable, never a page. An `index` shows inside the Route of an `index.tsx` beside it, which then has no `Index`. A path served twice fails generation. `describe` returns the route's `label` and `meta`, plain JSON. Siblings of any type sort by a numeric `meta.order`, those without one last - a Route class's `meta` field counts. With no Vite config, an installed `@expressive/mdx` is added for `.mdx`; with one, add `mdx()` from `@expressive/mdx/vite` - without it, an `.mdx` file in a route folder fails generation.

```tsx
// app/(blog)/index.tsx - /blog, and the frame of every route in (blog)/
import { Route } from "@expressive/web";
import { Component, set } from "@expressive/mvc";
import { posts } from "../../api/blog";

export default class Blog extends Route {
  label = "Blog";
  posts = set(() => posts(), true);

  Frame({ children }: { children?: Component.Node }) {
    return <main><h1>{this.label}</h1>{children}</main>;
  }

  Index() {
    return <ul>{this.posts.map(post => <li key={post}>{post}</li>)}</ul>;
  }

  Default({ path }: { path: string }) {
    return <h1>No post at {path}</h1>;
  }

  Fallback() {
    return <p>Loading…</p>;
  }

  Catch({ error }: { error: Error }) {
    return <button onClick={() => this.reset()}>{error.message} - retry</button>;
  }
}
```

- Paths are files. Any other path is served as the app with a 404 status, and the nearest `Default` renders it. A `Default` may throw `Redirect` - `path` maps old addresses.
- `reset()` builds the Route again where it stands, as if navigated to: a fresh instance, `new()` and required fields run again, the routes below remount. Override it to work first and call `super.reset()`, or to refresh in place. From outside: `Blog.get().reset()`.
- `render()` overridden routes by hand - the hooks go unused unless it places them (`<this.Index />`). `this.children` is the matched file route below, empty at the Route's own path. Code routes (`<Route to="x" as={X} />`, or `to` with content) belong only here - development warns of them in `Frame`, `Index` or `Default`, and of a placement in `Index` or `Default`, which places nothing. The server never sees them: a cold load of one gets a 404 status and the app routes it.
- A member beats its hook: a Route declaring `catch()` never shows `Default` or `Catch`; a `fallback` other than the default covers the Route's own data in place of `Fallback`, which still covers what `Frame` wraps.
- A `Component` class page is its own boundary - its `fallback` (default nothing) covers its data, not the `Fallback` above.
- `Route` is `@expressive/url`'s own class. Its hooks, `pages` and `reset()` work only on the Route a file exports; one rendered in code (`<Route as={X} />`) ignores them, and development warns once per class. It is its own boundary: without a `fallback` it shows nothing while it suspends - `fallback={false}` leaves that to the one above. Throw `Redirect` from `@expressive/url` there for a relative path; `@expressive/web`'s goes to the file route above, which resolves it.
- Write hooks as methods. An arrow field (`Index = () => …`) sees `this` but doesn't subscribe to what it reads, and editing it reloads the page.
- Style a hook by its key in the Route's map - `style(Blog, { _Frame: { _page: … }, _Index: { … } })` - `_Default`, `_Fallback` and `_Catch` too. The Route's top-level map styles only `render()` output.
- Placement: `<Route to="notes" label="Notes" />` - no `as`, no content - in `Frame` or `render()` mounts the file route `notes` there; it never shows in `children`. Unplaced file routes render in `children`. Placements are read from the JSX `Frame` or `render()` returns - through elements and pathless routes, not from inside another component's own render. A name with no file route fails in the browser, naming the file routes there.
- A placement's `label` names the level above the placed route - `Route.get().parent.label` reads it there.
- A pathless group, `<Route as={Staff}>…placements…</Route>`, renders `Staff` only where a route inside it matches; a plain `<Staff>…</Staff>` always renders.
- Navigating away from `Catch` (`this.go("/")`, a link, back) ends the error; returning to the path builds the Route again.
- Built when its route enters, with its params applied before `new()`; a param change rebuilds it, leaving destroys it. Its effects start in the browser only.
- Guard in `new()`: throw `Redirect` or `NotFound`. Data a page needs before it shows is a required field, `set(fn, true)`, read in `render()` - its route holds in-app navigation until it resolves, and shows `fallback` on a cold load; a rejection reaches `catch()`. An async `new()` holds nothing - its rejection reaches the `catch()` above. `new()` runs once per instance, so a sign-out guard there does not re-run - read the session while rendering when the page must react.
- `fallback` - shown while its data or a route below suspends on a cold load - `Fallback` is its component form. Default none - the nearest one above shows. Its own code load is the parent's.
- `catch(error)` - catches its data, guards and the routes below, `NotFound` included - `Default` and `Catch` are its component forms. Set `this.fallback` to show something; return a promise to hold it until it settles - resolving renders afresh. The path changing or a hot update ends it too. Throwing or rejecting hands the error to the `catch()` above; a route without one passes errors up. Unmatched paths below a folder throw `NotFound` there; with nothing to take it, the root shows a plain 404.
- Throw `Redirect` or `NotFound` while a route decides - in render, `new()`, a required field. From an event handler or effect, `Route.get().go(path)`. A `Redirect` to another origin or a path no route serves loads it in full (`window.location.assign`). A redirect immediately followed by another, or one that can't be followed (a bad URL or protocol), shows `catch()` or `Catch`; `a → b → c` stops at `b`.
- `label` - names the route for breadcrumbs (`Route.get().parent.label`), a string.
- `static paths()` - below a required or rest param, the absolute paths a prerendering build renders; may be async. Bundled with the client - no Node APIs; use static imports, `import.meta.glob` or an absolute-URL `fetch`.
- Generation imports every route module in Node to read its params' fields and `label` off `new X()` - keep browser globals out of module scope and field initialisers. Dev runs it in the dev server under the whole Vite config, re-running what an edit changed as Vite's module graph tracks it - `import.meta.glob` and plugins' watched files included. A build reads `vite.config.ts` and applies the plugins a build applies (by `apply`) but the host's own, without `buildEnd`/`closeBundle`; `.env` values reach `import.meta.env.NAME`. `api/` imports are empty there but for a blank class per class exported by name, and stylesheets empty - a CSS module's class names read as their keys.
- Hot reload keeps a Route and its state through edits to `render()`, its hooks and methods; an edit to `new()` rebuilds it, an edit to fields reloads the page. A hot update ends a shown `catch()` or `Catch`; a shown `Default` takes the edit in place.

Each module but the root is its own chunk, loaded on first entry - the `fallback` above covers it.

## Params

A param is a folder or file named `[name]` in `app/` - navigation info, not state: where the user is now. Static names beside it win, so each level keeps its list, its other pages, its detail and their support files in one folder:

```
app/(order)/index.tsx         /order           the list - a function, so /order/7 renders without it
app/(order)/(new).tsx         /order/new       not an id
app/(order)/[id]/index.tsx    /order/:id       the detail's Route, framing what's below
app/(order)/[id]/(log).tsx    /order/:id/log
app/(docs)/[...rest].tsx      /docs/*          rest: the path below, string[]
```

A route takes the params on its path - its own and those above it - as props. A Route class declares the ones it uses as fields; the initial value sets the type and default:

```tsx
// app/(room)/[id]/index.tsx - /room and /room/:id; (notes).tsx beside it serves /room/:id/notes
import { Route } from "@expressive/web";
import { set } from "@expressive/mvc";
import { enter } from "../../../api/room";

export default class Room extends Route {
  id = "new";
  name = set(() => enter(this.id), true);

  Index() {
    return <h1>{this.name}</h1>;
  }
}
```

```tsx
// app/(room)/[id]/(notes).tsx
export default ({ id }: { id: string }) => <h1>Notes for {id}</h1>;
```

- `id = ""` or `id = 0` - the URL must supply it. Another string or number - the bare path's default; such a `[name]` can't sit beside its folder's `index`, which serves that path too. `rest: string[] = []` on a `[...rest]` route - the rest of the path. The `[name]` module (`[id].tsx`, or `[id]/index.tsx`) sets the type for every route on its path - a function page below `[id]/index.tsx` with `id = 0` gets a number; with no Route field there it is a required string. Values arrive decoded, in `app/` and `api/` alike (`a%20b` → `"a b"`; each rest segment alone, `%2F` kept inside it); a segment that doesn't decode (`%ZZ`) arrives as written.
- A route below a param declares it with the same type or leaves it out - any other value fails generation (`id = false`, `id = null` too), naming the module that sets it. `Room.get().id` reads it from the Route that declares it.
- One param per folder; a name used twice on one path fails. A rest param's folder holds `index` alone.
- A static name wins over a param at its level: beside `(convoy)/(maker)/[id].tsx`, `/convoy/maker/3` is the maker and `/convoy/maker` a 404 in `(convoy)/index`'s `catch()` - never convoy "maker".
- A default serves the bare path and the param path: `/room` and `/room/new` render alike, as separate visits - moving between them rebuilds the route. A relative link on the bare path fills the default (`notes` on `/room` → `/room/new/notes`). `this.go({ id })` - or `Room.get().go({ id })` below - goes to the route's own path with it, defaults filled; only the route whose `[name]` it is sets it, while it matches; an empty, `.` or `..` value throws. Static names and number checks see the decoded segment (`/%73hop` is the static `shop`).
- A param change builds the Route again - a new id is a new page. A number that doesn't convert, or a missing required segment, doesn't match - the nearest `Default` or `catch()` above shows the 404 and nothing at the level loads.
- Typechecking can't see a param's folder: renaming `[id]` to `[key]` leaves a stale `id` field to read its default - rename the fields with the folder.
- Prerendering: a defaulted bare path renders like a static page; a required or rest param needs `static paths()`.
- `api/` declares params the same way, read on `this` by handlers and gates - see api/ routes.

## Commands

```
expressive dev                  Vite dev server with HMR and inspect's /__inspect relay
expressive dev --no-inspect     without the relay
expressive dev --port <n>       listen on <n> - over index.ts's port and Vite's
expressive dev --no-env         without copying .env into process.env
expressive dev build            dist/client and dist/server/index.js
expressive dev build --pretty   unminified client, stable filenames
expressive dev build --no-html  without prerendered pages
expressive dev build --no-env   same, for the build and the built server
expressive env                  write env.d.ts, warn of unset keys - expressive-env
expressive help [command]       commands, or one command's inputs
node dist/server/index.js       run the built service (default entry: port from index.ts, default 3000; a server.ts: whatever it starts)
```

Nothing is written into the project - the shell, entry and route tree are virtual under `/.expressive/`. `@expressive/web/vite` exports `expressive()` for a hand-written Vite config, hot reload included - add `inspect()` from `@expressive/inspect/vite` for the relay. Server code runs on Vite's module runner in dev, with Node's `import.meta`.

## Settings

`index.ts` default-exports `config({ ... })` from `@expressive/web` - identity, types the settings: `target`, `port`, `handle`. Any other key fails dev and the build by name. In a workspace also holding `@expressive/app`, that import is what makes `expressive dev` run this app as web - without it there, it fails.

`handle({ request, env, ctx, next, settle })` is fetch middleware around every request the host forwards - `api/` calls and routes, pages, static files. Return a `Response` to answer, nothing to pass.

```ts
// index.ts - db is SQLiteConnection.new(types, "app.db"), skill expressive-sql
export default config({
  handle: ({ next }) => db.session(() => next()),
});
```

- Nothing returned: `next()`'s reply if called, else `next()` is called - after `handle` returned, outside anything it wrapped. Other return values throw. `next()` once, and only until `handle` returns.
- Returning nothing is for a `handle` that doesn't wrap the app (a check, a log). A wrapping `handle` returns the wrapper with `return next()` inside: `({ next }) => db.session(() => next())`. Never `async ({ next }) => { await db.session(...); }` - `next()` is never called inside the session, so the app runs after it closed and fails with its error; dev warns once on a 5xx after a `handle` that returned nothing.
- `settle(reply)` sends the reply at once and resolves when its body has ended and all work handed to `send`, `background` or `ctx.waitUntil` has settled. Use it wherever the session gets its own client: `db.session(() => settle(next()), client).finally(() => client.end())` - with a plain `next()` that work outlives the session. A static file's body isn't waited for. Not inside `db.transaction`, which would commit after the reply.
- `next(request)` forwards a rewrite; a non-`Request` argument throws - wrap callbacks: `db.transaction(() => next())`. Read the body through `request.clone()` to still pass it on.
- `next()` resolves a `Response` with mutable headers (101 as is); a throw below resolves its error reply. A discarded reply's body is cancelled.
- Outside the request's scope: `Current`, `Cookies`, `get(Model)` throw in `handle`, work inside `next()`. Cookies go on the returned `Response`; after-work through `ctx.waitUntil`, or `Current.get().background(task)` below.
- A thrown `HttpError` answers its status - a call's error on a call, else JSON `{ message }` (`Redirect` sets `Location`). On a call, so does an `Error` class a plain module exports. Else a logged 500, message in dev only.
- Below it: an `api/` call or route under `/api`, else the file or `<path>/index.html` - Node: from `dist/client`; `fetch` target: from `assets`, default `env.ASSETS`; dev: from `public/`. Else the shell (`200.html`, else `index.html`) for GET or HEAD outside `build.assetsDir` - 200 where a page route matches, 404 for an unmatched navigation (`accept` has `text/html`), so the app shows its 404. Else a bare 404 - a stale chunk never gets HTML. Built, other methods get 404. Single-file (`app.tsx`): every navigation gets the shell with 200.
- With a non-root Vite `base`, `api/` serves under `<base>api` and `_` calls under `<base>`; pages don't route under one yet.
- Page routes are `app/` route modules with a `default`, at the patterns their `[name]` folders and files give - a rest param's below it. Any other navigation gets the shell with 404 and the app renders it - a code route, or the nearest `Default`; other requests there get the bare 404.
- Dev skips it for Vite's requests: outside `base`, `/@vite/*`, `/@id/*`, `/@fs/*`, `/node_modules/*`, `/.expressive/*` but calls, `/__inspect`, `/__open-in-editor`, `server.proxy` prefixes, bare `?import`/`?url`/`?raw`, source files outside `public/`. Calls (`api/` and `_`) and `/api` paths never skip. A passed request that is neither file nor navigation continues to Vite's middlewares with `handle`'s headers and forwarded request. Navigations get the shell first - a `vite.config.ts` plugin serving pages from its `configureServer` middleware needs `enforce: "pre"`.

`env` - the request's bindings, below.

Tests: `compose(settings)` from `@expressive/web/server` - `handle` over a stubbed `assets`, no `api/` routes: `await compose(settings)(new Request("http://x/a"), { assets: { fetch: async () => new Response(shell) } })`. Options also take `env` and `ctx`. Test a route's logic as a plain function in a plain module beside it that the route calls with what it reads: `export function GET(this: { id: string }) { return photo(this.id); }`, then test `photo("7")`.

## server.ts

Without it, `dist/server/index.js` is a server on the variable `PORT`, else `port`, else 3000 (Node) - `SIGTERM` / `SIGINT` give open requests five seconds, then exit - or the app plus `index.ts`'s named exports (fetch target). A root `server.ts` replaces that - bundled as the entry, its exports kept. It imports the app (`handle`, `api/`, pages, the shell):

- `@expressive/web/fetch` - `{ fetch(request, env?, ctx?) }`. Names the interface, not the deploy target: Bun on the node target imports it too. Pages from `env.ASSETS` on the fetch target, `dist/client` on Node.
- `@expressive/web/node` - a Node listener `(req, res)` over `dist/client`, node target only. Answers every request - `express().use(handler)` runs nothing after it. An unreadable request gets 400.
- On Node, `env` is the host's plain object (anything else ignored) over `process.env` and `.env`.
- `target` still picks the bundling - Node keeps `node_modules` installed, fetch bundles every dependency.
- Server build only: a client import fails the build, any import fails `expressive dev` (dev never runs `server.ts`), elsewhere they throw - unit-test `handle` through `compose`.
- Node: `dist/server/index.js` fills `process.env` from `.env` unless `--no-env`, then re-exports `server.ts`'s default. Other exports stay in `app.js`.
- `node dist/server/index.js` serves only what `server.ts` starts - `export default app` alone exits. It is for hosts that serve a default export: Bun, on its own port (`PORT`, else 3000), not `settings.port`. Bun passes its `Server` as `env`; the app ignores it.

```ts
// server.ts - Node
import { createServer } from "node:http";
import handler from "@expressive/web/node";

createServer(handler).listen(8080);
```

```ts
// server.ts - Bun
import app from "@expressive/web/fetch";

export default app;
```

- A `server.ts` importing neither builds with a warning - it serves none of the app.
- On the fetch target, `index.ts` exporting anything besides its default fails the build once `server.ts` exists - export those from `server.ts`.

## api/ routes

A root `api/` folder beside `app/` is server code under `/api`. `(name).ts` is an HTTP route - verbs or a `default` - and the only module in the URL tree: `api/(logout).ts` → `/api/logout`, `api/photo/[id].ts` → `/api/photo/:id`. It may export helpers for other server modules; the client imports only its types. An export differing from a served name only by case (`post`), or `HEAD`, fails. Any other file is plain code - a helper, a store, calls - and exports anything; the async functions the client imports from it are its calls, and nothing else of it is served. An `index.ts` is plain too, but for its `default`, its folder's gate; its calls are at the folder's path (`api/account/index.ts` → `/api/account/<name>`). No name in `api/` holds `"`, `:`, `*`, `#`, `?`, `%` or `\`. Folders are plain - `api/account/` holds `(me).ts` at `/api/account/me`; the route at `/api/account` is `api/(account).ts` beside it. `*.test.*`, `*.spec.*`, `.d.ts` are skipped. Routes take no parameters; read the request from `Current`, URL params on `this`:

- A `[name]` file is a route at that param, a `[name]/` folder holds the routes, calls and gate below it, `[...name].ts` a route taking the rest - a rest folder fails. One param per folder - `[id].ts` and `[id]/` are one - none named twice on a path, each an identifier.
- Handlers and gates get the params matched on their path as `this`, theirs and those above, typed by the author: `export function GET(this: { id: string })` - a function, not an arrow. Every value is a decoded string, a rest a `string[]` of decoded segments: no numbers, no defaults - check a number and throw `NotFound` yourself, and serve a bare path from its own route (`api/(page).ts` beside `api/page/[n].ts`).
- `Current.get().params` stays the raw, untyped match - a catch-all's rest in `"*"`.
- A stale `export const Params` on a route or gate fails, naming the `[name]` that replaced it.

```ts
// api/store.ts - plain code
export const photo = (id: string) => db.photos.find(id);

// api/photo/[id].ts
import { photo } from "../store";

export function GET(this: { id: string }) {
  return photo(this.id);
}

// api/account/index.ts - the folder's gate
export default () => {
  Session.new(); // async new() throws Unauthorized to refuse
};

// api/account/(me).ts
export const GET = () => Session.get().user;

// api/(legacy).ts - mount a fetch handler (Hono, an auth library) on /api/legacy and below
export default () => legacy.fetch;
```

- `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS` answer that method on the module's path. Returned value: `Response` as is, object/array as JSON, string as text, nothing 204. HEAD runs `GET` without the body. Other methods: 405 with `Allow`. OPTIONS is never synthesised - CORS and preflight go in `handle` or a folder gate.
- HEAD runs `GET`'s side effects, and GETs get prefetched - nothing that changes state on `GET`. Logout is `POST`.
- A throw other than `HttpError` in a route or gate: logged 500, message in dev only.
- `default` in a route: catch-all for every method on its path and below it where no deeper route matches - the rest in `Current.get().params["*"]`. Routes take no arguments, so return the handler - a returned function (from a verb too) is called with `(request, env, ctx)`. The path is not rewritten - give the mounted app its base path (`basePath("/api/legacy")`). Bind a `fetch` that needs `this`.
- `default` in a folder's `index.ts`: the folder's gate, before every route and call below, and the route named for the folder beside it, outermost first, on unmatched paths too. Return nothing to pass, throw to refuse (`HttpError` → its status as JSON `{ message }`, else logged 500), return a `Response` or fetch handler to answer - anything else, `true` and `false` included, refuses with a logged 500 - `Current.get().next()` to wrap. Its Models are `X.get()`-able below until the request ends. Sees its own folder's params; routes see the full match's. Verbs in an `index.ts` fail, and so does one with no `default` that exports anything but calls, classes and types (`export const gate`, `defualt`) - dev refuses the folder's requests until fixed. One with calls alone, or re-exporting from another module, has no gate - a misnamed async or re-exported gate passes unnoticed.
- No route for the path - a gate's or a plain module's included: JSON 404, never the shell.
- Exact, case-sensitive, on decoded segments (`/api/caf%C3%A9` → `api/(café).ts`); fixed beats a param beats a rest or `default`, no backtracking - `/api/admin/users` 404s under `api/admin/` without `(users).ts`. So `api/convoy/[id].ts` serves `/api/convoy/:id` under `api/convoy/index.ts`'s gate, and `api/convoy/(maker).ts` keeps `maker` from ever being an id. A bad `%` escape is 400; an empty segment never matches, except inside a rest after its first.
- Params arrive decoded, slashes included - never join one onto a file path.
- A route serves verbs or a `default`; an async function the app imports from a plain module is a call. Either may export `Error` subclasses and types. The app imports a call and gets a typed stub; it runs on the server. A call is `POST /api/<module>/<name>`, `content-type: application/json`, its body an object keyed by parameter name - one destructured parameter is the body itself, a rest one a key holding an array, none no body (an array by position also works - provisional). Reply: the value as JSON, 204 for `undefined`, or `application/problem+json` with `type` naming the error class. A call URL is always the call's: another method is 405, another content-type 415, `Sec-Fetch-Site: cross-site` 403 - verbs other than `GET`/`HEAD`/`OPTIONS` refuse cross-site too. Parameter names are part of the wire. Always `POST` - export `GET` to serve a GET.

  ```ts
  // api/account/index.ts - gates account/, (account).ts and account.ts beside it
  export default () => void Session.new();

  // api/(account).ts - GET /api/account
  export const GET = () => Session.get().user;

  // api/account.ts - calls at /api/account/<name>
  export class Taken extends Error { status = 409; }
  export async function rename(name: string) { /* throw new Taken(...) to refuse */ }

  // app/(me)/index.tsx
  import { rename, Taken } from "../../api/account";
  ```

  - A plain module beside a same-named folder belongs to it: the folder's gates run before its calls. Its path is never a route - `(name).ts` beside it serves that. An imported call named like a route in the folder fails dev and the build.
  - Folder gates run before a call as before a verb - a refusal rejects it with the gate's error, gate Models are `X.get()`-able in it, `next` wraps it.
  - An `Error` subclass a plain module exports rejects on the client as the same class, fields kept - a gate's too. Any other error a call or its gate throws is a logged 500, message in dev only. A gate answering a call with its own `Response` - not JSON 2xx or 204 - rejects it with an `HttpError` of that status and its body text. An `Error` class only a route exports arrives as a plain `Error` with its message and fields - declare one the client must catch in the call file and import it into the gate. `type` and `detail` are the reply's: an error class declaring either fails the build.
  - Only the calls client code imports are callable, in dev too - registered as the importing module is transformed, so a call nothing imports 404s. A namespace import, `export *` or a dynamic `import()` of the module takes all of its calls. The server build holds a plain module only through what reaches it - a route's or gate's import, or the client's calls and error classes by name - so one nothing reaches (fixtures, dev tooling) never ships.
  - Static paths only: an imported call below a `[name]` folder fails dev and the build - take the id as an argument, or move the call to a `_` module, which takes params.
  - The client may import a plain module's async functions, `Error` subclasses, [remote classes](#remote-classes) and types - importing any other name fails; only types from a route.
  - Re-exports of other `api/` modules' calls and classes cross: `export * as orders from "./orders"`, `export { search } from "./catalog"`, `export *`. Each is served at its declaring module's path, under its gates, once the client imports it.
  - Guarding a page: a required field on its route class calls, `set(() => members(this.id), true)`, read in `render()`, so the folder gates run before the page shows. A `Redirect` (or a subclass) navigates - any other error, 3xx `status` included, reaches `catch()`; settling what it returns builds the route again. Every call still runs its gates.
- `Cookies` (from `@expressive/web/server`): a subclass declares cookies as fields; `AppCookies.get()` reads this request's and `AppCookies.set({ ... })` sends `Set-Cookie` with the reply. `Current` is the lower level, in calls, gates and routes: `.request`, `.url`, `.cookies`, `.params`, `.env`, read-only, and `setHeader(name, value)`. Gates and routes also read the body and reply through it - `json(check?)`, `text()`, `send`, `ctx` - `expressive-rpc/SKILL.md#replying-from-a-gate-or-route`.
- Values beyond JSON (`Date`, `Map`, `BigInt`, …) cross calls tagged - `expressive-rpc/SKILL.md#values`.
- Process-wide state: a module-level `X.new(Context.root)`, found by `get()` from any call.
- Fail dev and the build: a route with no verbs and no `default`, or both; a class gate; verbs in a plain module or an `index.ts`; an `export const Params`; `export *` in a route (build only - list verbs by name); a `(name)/` folder, a `[...name]/` folder, a param it can't name, a name starting with `:` or `*`; two of a kind on one path (`api/(dev).ts` + `api/(dev).tsx`); one error class name exported by a gate and a route on one path (build; dev logs on save); `app/api/`, `app/api.tsx`, `public/api/` beside `api/`, any case; a client import - through aliases too - of anything but types from a route, or of a plain module's name that isn't a call or `Error` class, a call under a param, a call named like a route in its folder, or an error class or call another module on its path exports too.
- Dev loads routes per request on the module runner - edits to routes and their helpers, and added, removed or renamed files, land on the next one. A server edit runs that file and its importers again; Models made at a file's top level with `X.new()` keep their state (`expressive-dev/SKILL.md#server-edits-in-dev`). A page open stays as it is, and calls run the new code; it updates as calls, their signatures or served classes are added, removed or changed. A save logs these errors; a broken route's requests answer a 500 naming it; a helper that doesn't parse fails only the routes importing it. Never prerendered.

## _ modules

Server code a route uses sits in its folder. In a route folder or `app/`: `_index.ts` is the folder's server module, `_name.ts` a named one. A module is one file - its support code goes in `api/`; `_` folders fail.

```ts
// app/(admin)/_index.ts - gates (admin)/ and below; calls at POST /admin/<name>
export default () => void Session.new();
export class Taken extends Error { status = 409; }
export async function rename(id: string, name: string) { /* throw new Taken(...) to refuse */ }

// app/(admin)/_report.ts - its default gates only its own calls, at POST /admin/report/<name>
export async function monthly() {}

// app/(admin)/index.tsx
import { rename, Taken } from "./_index";
```

- Async exports the client imports are calls, as from a plain `api/` module - same wire, stubs, imported-only serving, `Error` classes by id (`/admin#Taken`), types. Nothing else imports from a `_` module on the client.
- A named module's name is free - no route needed, several per folder. `_name.ts` beside a leaf `(name).tsx` is fine; beside a `(name)/` folder it fails - that folder's module is `(name)/_index.ts`.
- `default` is a gate, never a call - re-exported too (`export { default } from`; `export *` carries none): `_index.ts`'s gates its folder and below, a named one's its own calls. Outermost first (`app/_index.ts` first), before every call, each time - `api/` gate semantics: throw to refuse (`HttpError` → status), `next` wraps, gate Models `X.get()`-able in the call. Nothing runs on page loads - guard a page from its Route. `api/index.ts` doesn't gate `_` calls.
- Direct imports only from the module's own folder and below - client and server, `api/` too, any path spelling. The build holds `index.html` to it as well; dev can't - Vite gives every module request `index.html` as its importer. A leaf `(claim).tsx` may import a sibling `./_report`; keep a module to one route with `(route)/_index.ts`. Shared server code goes in `api/`. A plain module in the folder may re-export a `_` module's calls further out - only stubs reach the client and gates still run: gates, not the import rule, are the security boundary.
- Pages answer GET, calls POST - a call never shadows a page; other methods on page paths behave as before. One server serves both, dev and both targets.
- Stubbed at generation and prerendering; never in the client bundle. Workers get stubs from `_` and `api/` under the same rules.
- Dev's dependency scan starts from route modules, so a module no route imports - a worker loaded by `new URL("./w.ts", import.meta.url)` - isn't scanned at startup; list it in `optimizeDeps.entries` to skip the one-time reload when its dependencies are found.
- Server scripts (`_` modules; `.ts .tsx .js .jsx .mjs .cjs .mts .cts` under `api/`) never reach the client through Vite's module graph, emitted assets or asset inlining: the client and worker builds fail on a `_` or `api/` file as a chunk module or emitted asset, or on a server script inlined as a base64 `data:` URI (Vite's inlining) in JS, CSS or HTML ("dist would carry ...").
- Outside it: style preprocessors reading files themselves (Less `@import (inline)`/`data-uri()`, `@import`, `composes`), plugins reading files and emitting their own output, and `publicDir`. Other `api/` files stay out of chunks and emitted assets - keep server-only data in scripts.
- A `_` module is an ES module - `.ts .tsx .js .jsx .mjs .mts`; `_name.cjs`/`.cts` fails generation.
- `_name.css`/`.scss`/`.less`/... is a plain file, not a `_` module - Sass partials work in `app/`.
- A `_` default that isn't a function at runtime refuses every call below it with 500 - dev and both builds.
- A `_` module in a `[name]/` folder is served at its real path (`(order)/[id]/_index.ts`'s `total` is `POST /order/:id/total`; `_notes.ts` beside it `POST /order/:id/notes/<call>`). Its calls and default gate read the matched params on `this` as strings - `export default function (this: { id: string }) { ... }`; gates above run outermost first, each with its own level's params. Give each call a bare overload - `export async function total(): Promise<number>;` above `export async function total(this: { id: string }) { ... }` - so the client calls it without `this`. The client fills params from the page's path as the call is made - after an `await`, the page the user is on by then; before a navigation, the page it was made on; a call made outside the folder's pages rejects, naming the param it lacks. Param paths are page-only: anywhere else, a worker included, such a call rejects; other calls go out as they are. Params on `this` are client input - decoded, unvalidated, any string (`/`, `..` included); a page's `id = 0` doesn't constrain the call, and `POST /order/new/total` reaches `[id]`'s `total` with id `"new"` - check them like arguments. A module beside a param folder that a param path also serves, call name included, fails the build (`(vault)/_ledger.ts`'s `x` beside `(vault)/[id]/_index.ts`'s `x`) - unless its folder routes a page, which the param never takes (`(order)/(new)/` with an index beside `(order)/[id]/`). A `_` module in a `[...name]/` folder fails generation. A param never collides with `/api` or `build.assetsDir` - a static name wins over a param.
- Fail generation: `(_x)`; any `_` folder; `_.ts` (use `_index.ts`); a module or route name holding `" : * # ? % \`; a `_` file in a plain folder; a `_` file that isn't an ES module script; two `_` modules on one path (`_index.ts` + `_index.tsx`); any link under `app/` (file or folder, wherever it points - move the files in); an unreadable folder under `app/`. Dotfiles, `node_modules` and tests are skipped, links included.
- Fail the build (in dev, refuse that module's calls - below): `_name.ts` beside a `(name)/` folder; a call under `/api` beside an `api/` folder, or under `build.assetsDir` (every segment compared - the message names the folder, module or call to rename); a class gate; a gate with no call or remote class at or below it; a `_` module that doesn't parse. A `_index.ts` call named like a sibling module or route is fine - different path or method. The build also fails on a problem in an unimported `_` module, as for `api/`.
- Privacy is by real path: a hard link without a `_` name is an ordinary client file - importing it (`?raw` too) ships it; inlining it as a `data:` URI fails when its bytes match a server script.
- Dev: editing a `_` module re-registers its calls; adding or removing one updates routing. A save under `app/` logs each `_` problem once. A broken module serves nothing: a call at or below its path (below a broken gate, all it gates) answers 500 naming the problem; pages, other modules, `handle` and every POST that isn't a call keep working. A broken module's gate refuses inside dispatch, so a `handle` rewriting the URL reaches it too. Its own unrouted calls are told apart by its exported names as last scanned, read from its text when it doesn't parse; while generation fails, the last listing's calls answer its error. Unknown, so passed on: a call added since, or any call when generation broke before the session's first POST. A link added under `app/` fails generation on the next change. Any request for a `_` file - path, `/@fs/`, `/@id/`, any query - answers 404, module stubs aside.

## Remote classes

A plain `api/` module, an `index.ts` or a `_` module may export a class extending one a package's `rpc-runtime` exports. The page imports it and gets the package's client class; each use is one call to the server's class. `@expressive/orm`, `sql` and `postgres` entities are such classes:

```ts
// api/notes.ts
import { SQLiteConnection, Type, str } from "@expressive/sql";

export class Note extends Type {
  text = str();

  protected static read() { return true; }                          // every row, to anyone
  protected static write(op: string) { return op == "insert"; }
}

export const db = await SQLiteConnection.new({ Note }, "app.db");   // awaited, creates missing tables
```

```tsx
// app/(notes)/index.tsx
import { Route } from "@expressive/web";
import { set } from "@expressive/mvc";
import { Note } from "../../api/notes";

export default class Notes extends Route {
  notes = set(() => Note.query({}, 20), true);

  async add() {
    await Note.insert({ text: "Hello" });
    this.reset();
  }

  Index() {
    return (
      <>
        <button onClick={this.add}>Add</button>
        <ul>{this.notes.map(note => <li key={note.id}>{note.text}</li>)}</ul>
      </>
    );
  }
}
```

An entity's `read` and `write` rules are its access control - with neither, nothing is served. A gate covers only requests to the class behind it, and a request to one class can reach the others of its connection, so give every class rules. Read `expressive-orm/SKILL.md#from-a-server-module` first. For a package's own classes: `expressive-rpc/SKILL.md#classes-from-a-package`.

- The package must export `./rpc-runtime`. Without one a class is as before: an `Error` subclass crosses, any other stays on the server.
- Served as `POST /api/<module>/<class>`, the name in kebab case (`UserProfile` at `user-profile`) - a `_` module's at its own path - under the folder's gates, as a call is: a refusal rejects with the gate's error. Another export, module or folder at that path fails dev and the build.
- Only a class client code imports by name is served, in dev too; a namespace import, `export *` or dynamic `import()` takes every one, and in dev so does a page of a plugin's file type (`.mdx`) importing the module directly. An import nothing uses still serves its class - take one used as a type with `import type`. The build drops the client class of one nothing uses.
- Plain modules, an `index.ts` and `_` modules - one in a route stays on the server, as all its exports do. Re-exported by another `api/` module, it is served where it is declared, under that folder's gates.
- Static paths only in `api/`: an imported class below a `[name]` folder fails dev and the build. In a `_` module of a `[name]/` folder its calls fill params from the page, as that module's do.
- Generation loads the class blank: extend it or build a `Query` on it at module scope, call its statics and await the query from methods. One read or awaited as a route module loads, or in a route's field initialiser, fails generation.
- Prerendering loads the client class from `rpc-runtime`. A send during a page's render is a call - that page stays in the browser.
- A class whose base has no `static server`, or whose `server` throws, is async or returns no function, answers its own calls 500 - naming it in dev - at the first call, not at startup. The module's other calls run.
- Dev follows edits to the class's module. Restart after changing a package's `rpc-runtime` or `package.json`.

## env and index.dev.ts

`handle`'s `env` and `Current.get().env`:
- `fetch` target: the host's `env` object as is.
- Node and dev: read-only over `process.env`, `.env` files and `index.dev.ts`'s `env()` (dev). Live objects from `env()` (`DB`) always come through; strings from the shell or `.env` override `env()`'s strings (wrangler's production `vars`); `process.env` beats `.env`.

`expressive dev` reads `index.dev.ts` in place of `index.ts` when it exists; the build never does, so its imports reach no bundle. It imports `./index` (no extension - no tsconfig flag), sets `settings.env`, default-exports the settings. `env` set in `index.ts`, a `bindings` export, or no default export in `index.dev.ts` fails dev and the build.

- `env()` runs once per dev server, again only after a throw - changing it needs a restart. `null`/`undefined` binds nothing.
- `{ ...env }` and `Object.keys(env)` see only `env()`'s keys on Node and in dev - read keys by name.
- `Env` carries the keys `expressive env` declares in `env.d.ts`, plus an app's `declare module "@expressive/web" { interface Env { … } }`.
- On Node, open an app-owned database in a module instead. Workers bindings: Fetch target.

## Fetch target

`config({ target: "fetch" })` builds `dist/server/index.js` as a module, every dependency bundled, for a host that calls its default export's `fetch(request, env, ctx)`.

- Platform handlers (`scheduled`) go in `server.ts`'s default beside `...app`. Dev never runs it.
- `env` is the host's second `fetch` argument - in `handle` and `Current.get().env` - with no `process.env` or `.env` layer.
- Without `server.ts`, named exports of `index.ts` are re-exported - listed ones, not `export *`; types need `export type`. With it, `server.ts` exports them, and one left in `index.ts` fails the build.
- `index.ts` also loads in Node (build, dev) - import host-only modules lazily, list them in `vite.config.ts`'s `build.rollupOptions.external`; resolve conditions go there too.
- The bundle imports `node:async_hooks`.
- No boot file - `.env` does not fill `process.env`; the host's bindings are the environment.

Cloudflare Workers with static assets - a D1 session per request, a cron; pages and the shell come from `ASSETS`:

```ts
// index.ts - d1 is app code wrapping a D1 binding in sql's Engine
import { config } from "@expressive/web";

declare module "@expressive/web" { interface Env { DB: D1Database } }

export default config({
  target: "fetch",
  handle: ({ env, next, settle }) => db.session(() => settle(next()), d1(env.DB)),
});

// server.ts
import type { Env } from "@expressive/web";
import app from "@expressive/web/fetch";

export { Room } from "./room";   // a Durable Object class

export default {
  ...app,
  scheduled: (event: ScheduledController, env: Env) => db.session(() => sweep(), d1(env.DB)),
};
```

The binding must be named `ASSETS`; under another name, pass it: `fetch: (request, env, ctx) => app.fetch(request, { ...env, ASSETS: env.STATIC }, ctx)`.

Dev gets the same bindings from wrangler's local platform:

```ts
// index.dev.ts
import type { Env } from "@expressive/web";
import { getPlatformProxy } from "wrangler";
import settings from "./index";

settings.env = async () => (await getPlatformProxy<Env>()).env;

export default settings;
```

Local tables: `wrangler d1 migrations apply DB --local` - dev runs no migrations.

`wrangler.jsonc`: `"main": "dist/server/index.js"`, `"compatibility_flags": ["nodejs_compat"]`, `"assets": { "directory": "dist/client", "binding": "ASSETS", "run_worker_first": ["/*", "!/assets/*"] }`. Without `run_worker_first` a request for a path with a file skips the Worker, `handle` included. Leave `not_found_handling` unset - single-page mode serves the prerendered home page for client routes.

## Environment

`.env` files are built in - `expressive-env/SKILL.md` covers files, modes, types and editing.

```ts
import { env } from "@expressive/web";

const db = connect(env.DATABASE_URL);
```

- `env` reads keys on the server; in the browser only `PUBLIC_` keys, read at build - any other throws. A custom prefix: `env({ prefix: "CLIENT" })` from `@expressive/env/vite` in `vite.config.ts`, which replaces the host's.
- The same files fill `process.env` in dev, during `dev build` and at the built server's boot, for dependencies that read it - keys already set and `NODE_ENV` are left alone. `--no-env` skips this; `env` reads the files either way. Elsewhere - a script, a tool, a `--no-env` app opting back in - call `registerEnv()` from `@expressive/web/server` first.
- Mode is `NODE_ENV`, for client and server alike - `development` in dev, `production` for a build and a built server it is unset for. Files load from the working directory; a `vite.config.ts` `root` elsewhere splits the two sides.
- Types: run `expressive env` (a `prepare` script fits) - dev does not create `env.d.ts`, only refreshes it on `.env` changes.

## The document

The root route's `Frame` may return the whole document - no `index.html` needed:

```tsx
// app/index.tsx
export default class Site extends Route {
  locale = "en";

  Frame({ children }: { children?: Component.Node }) {
    return (
      <html lang={this.locale}>
        <head>
          <title>Site</title>
          <link rel="icon" href="/icon.svg" />
          <script src="./theme.ts" />
        </head>
        <body className="app">{children}</body>
      </html>
    );
  }
}
```

- An app of one page may return it from that page's function (`app/index.tsx` or `app.tsx`). With more routes, a function index is one page among them - use `Frame`. A build fails for an `<html>` that surrounds only some pages.
- Every page opens in it, prerendered or not. Dev and the build render the `Frame` in Node down to `<body>`, for no page in particular: no page runs, and `this.path` or params say nothing. If it throws, calls the server or takes over 5s, a warning says why and pages open in the default document until scripts load.
- What it makes from the path - a canonical link, JSON-LD - is on each prerendered page and left out of `200.html`. An inline `<script>` or `<style>` and a `<base>` in the head stay as served.
- Charset, viewport, `#root` and the entry script are added.
- In the browser, attributes of `<html>` and `<body>` and the head's `<title>`, `<meta>` and `<link>` stay live, and a page's own replace them (`expressive-dom/SKILL.md#head-elements`).
- `<script src="./theme.ts" />` builds a file - see Scripts.
- `href` is left as written: serve the file from `public/`.
- With an `index.html` too, the `Frame` wins where both say something.

## Scripts

Code that must run before the page shows - a stored theme, analytics - is a file beside the root route, named by a relative `src` in the document's `<head>`: `<script src="./theme.ts" />`.

- Bundled on its own with its imports, to a hashed file in `assets/`. An edit reloads the page in dev.
- Classic: runs before the first paint and blocks it - keep it small. `type="module"` runs after parsing. Once per page load, never on a render.
- Imports scripts and JSON only: `api/` and `_` modules, styles and `import.meta.url` fail the build, as does a missing file.
- A class it adds to `<html>` stays beside the `Frame`'s own `className`; any other attribute both write is the `Frame`'s once it renders.
- A `src` starting with `/` or a URL is left as written. So is any `<script>` outside the document's head - import a page's code instead.

## Images

`<img src="./harbor.jpg" alt="…" />`, or `![…](./harbor.jpg)` in `.mdx`: a literal `src` starting `./` or `../`, relative to the module, builds that file. Prefer it to an import or `public/` for content images.

- With `sharp` installed in the app (`npm install --save-dev sharp`), a build makes WebP copies 480-2700px wide as `srcSet` with `sizes`, and inlines a blurred preview as the element's `background`. Without it, only `width` and `height`.
- Added everywhere: `width`, `height`, `loading="lazy"`, `decoding="async"`. Write `loading="eager"` on a page's first visible image.
- The element's own props win. One literal `width` or `height` derives the other. `srcSet` replaces the generated one and drops `sizes`. `style` merges over the preview. A spread after `src` drops everything but the URL - spread first. On an eager image sized by CSS, write `sizes`.
- Left as written: `/harbor.jpg` (`public/`), URLs, expressions (`src={photo.url}`), `<source>`, modules in `node_modules`, `api/` and `_` modules. To pick between local files at runtime, import them - plain URLs.
- SVG, GIF and animated files keep their file, with a size. See-through and tiny images get no preview.
- CSS setting only `width` keeps the shape; only `height` needs `width: auto`. `object-fit: contain` shows the preview around the image - `style={{ background: "none" }}`.
- Copies lose EXIF, location included; an original published as is keeps it.
- Dev shows the original. A missing file fails, as does one in `api/` or under a `_` name.

## Prerendering

`expressive dev build` (and `runBuild` from `@expressive/web/vite`) builds, then renders each page with `renderToString` (`expressive-dom/SKILL.md#server-rendering`) to `dist/client/<path>/index.html` - markup in `#root`, its `head` ahead of the shell's `<title>` and in place of the shell's tags for the same things (`expressive-dom/SKILL.md#head-elements`), its `css` as a `<style>`. The client hydrates a page prerendered for its path - after loading the route code that page's render used, so a lazy route renders without suspending - and renders anything else fresh. `--no-html` / `{ html: false }` opts out; a failure of the whole step - no empty `<div id="root">` in the shell, a bundle that will not load, a throwing `static paths()` - warns and keeps the client-only build.

- Rendered: every page with no required or rest param above it, plus what `static paths()` lists below one. A listed path no route matches warns and is skipped.
- Server-bound pages stay in the browser - the build never runs server code. During a page's render, calling an `api/` call (`new()` included) aborts that page alone, counted in the summary. A call from an event handler or effect never runs, so its page still renders. A route class that calls the server while built leaves every page below to the browser. A `static paths()` that calls the server lists nothing.
- A page that throws `Redirect` or `NotFound` stays client-rendered and is counted once in the summary. Rendering nothing, another throw or taking over 30s warns per page. A default class awaits `new()` before render; its rejection fails the page. A class built during render may reject later and warn.
- A page's module runs in the build process. A timer it starts at import holds the command open: it exits five seconds after the build settles, with a line on stderr.
- `new()` runs at build and effects do not - DOM listeners and browser-only reads belong in effects. `typeof window` detects the build (`import.meta.env.SSR` is false); a module reading `window` or `document` at load fails the whole step.
- The empty shell is kept as `200.html`; the built service serves `<path>/index.html`, then it. A static host should fall back to `200.html`. One that falls back to the root `index.html` (Cloudflare Pages without a `404.html`) still boots the right page, after showing the home page until scripts load.
