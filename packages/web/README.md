# @expressive/web

Web apps on Expressive, with one install and one command: pages from files, server functions and
database classes a page imports directly, `api/` routes and static prerendering, over Vite.

```bash
npm install @expressive/web @expressive/mvc
npx expressive dev
```

An app imports everything but Models from this package. `@expressive/dom` renders its pages,
`@expressive/url` routes the tree `app/` generates, and `@expressive/dev` serves it - for `api/` alone,
install that one instead. For `.mdx` pages, add
[`@expressive/mdx`](https://www.npmjs.com/package/@expressive/mdx).

Pages that need nothing at request time are written as HTML by the build. The rest render in the
browser - there is no per-request server rendering.

Agents: models know little of Expressive from training. Read `skills/expressive-web/app.md` in this package before
writing an app; `SKILL.md` beside it covers the rest.

## Project layout

```
app/                      file-based routes - frontend only; (name) routes, the rest is code
  index.tsx               /               the root route
  (about).tsx             /about          a leaf
  (blog)/index.tsx        /blog           a routed folder; its index is the folder's route - a Route frames below
  (post)/[slug].tsx       /post/:slug     a param - see Params
  (order)/index.tsx       /order          the list - a function, the folder's page alone
  (order)/(new).tsx       /order/new      a static name beats the param beside it
  (order)/[id]/index.tsx  /order/:id      the detail, framing the routes below it
  (order)/[id]/(log).tsx  /order/:id/log
  (docs)/[...rest].tsx    /docs/*         a rest param
  (admin)/_index.ts       POST /admin/<call>         the folder's server module - see _ modules
  (admin)/_report.ts      POST /admin/report/<call>  a named server module
  format.ts               -               plain - code, never a route
  ui/                     -               plain - code, never routed
app.tsx | src/app.tsx     single root component instead of app/ (default export); with neither, api/ is served alone
api/                      optional server code under /api (api/, below)
  (hello).ts              /api/hello      an HTTP route
  photo/[id].ts           /api/photo/:id  a param, on this in the handler
  account.ts              -               plain code - what the app imports is called at /api/account/<name>
  account/index.ts        -               default: the gate for account/ and what is named account; the rest plain code
  store.ts                -               plain code the app doesn't import, never served
index.ts                  optional server settings: export default config({ port, handle, target })
server.ts                 optional server entry over the built app from @expressive/web/fetch or /node (Server entry, below)
index.dev.ts              optional, dev only: index.ts's settings plus env(), the bindings a host would pass
index.html                optional, instead of an `<html>` in the root `Frame` (#root and the entry script are injected if missing)
vite.config.ts            optional, merged under the host's config
```

In `app/`, `(name).tsx` is a route and `(name)/` a routed folder whose `index.tsx` is its own module;
the segment is `name`. Plain files and folders are code - never routed. A `(name)`
below a plain folder is unreachable and fails generation. A name starting with one `_` is server
code (see `_` modules) - never a route, never in the client bundle, and private to its folder; `(_name)`
fails, and tools' `__snapshots__` and `__mocks__` are left alone. `*.test.*`, `*.spec.*` and `.d.ts` files
are never routes. `(name).tsx` beside a `(name)/` folder that routes anything fails - the folder's
page is its `index`. `[name]` and
`[...name]` are params (see Params).

House style: a route module holds its own page or Route class, never a re-export. Support files
beside it import the route from `"."`.

A param without a name (`[]`, `[...]`), one that isn't an identifier, one named for a prop the
route owns (`[children]`, `[path]`, `[Index]`…), and `:x` or `*x` names fail generation. Until a `(name)`
route exists, a plain file exporting `Page`, `Layout`, `Loading`, `Catch` or `Params` fails with its
rename to `(name)`.

A Vite plugin can make a file type it compiles into pages, declaring it in its `api`:

```ts
api: { expressiveRoutes: { extensions: [".mdx"], describe: module => ({ label, meta }) } }
```

`RouteType` from `@expressive/web/vite` types the object. Files of a declared type follow these rules:

- In a route folder each is a page by its plain name, its `default` export the page: `(docs)/guide.mdx` serves
  `/docs/guide`. Parentheses fail generation; `[name]` is a param.
- Folders still take parentheses: a page in a plain folder fails generation.
- A name starting with `_` is a partial: importable, never a page.
- An `index` is its folder's page, shown inside the Route of an `index.tsx` beside it. Two files serving one path,
  that Route's own `Index` included, fail generation.
- `describe` gives the route its `label` and `meta`, plain JSON, from the loaded module.

Sibling routes of any type sort by a numeric `meta.order` - on a Route class, `meta = { order: 1 }` - those without one last.

To choose the routes in a folder yourself, list them in `pages` on its Route:

```tsx
// app/(docs)/index.tsx
export default class Docs extends Route {
  pages = ["setup", "guides", "[id]"];
}
```

- Each name is a file or folder there, plain or in parentheses: `"setup"` is `setup.tsx`, `setup.mdx` or `setup/`.
- The list is complete. A name without a page fails generation, and so does an `.mdx` page, a `(name)` or a param
  left out of it. The folder's own `index` is shown without being listed.
- It can change while the app runs, to reorder pages or withhold them. It can't add one the initial list didn't have.

`index.json` states the same without a class: `{ "label": "Guides", "pages": ["b", "a"] }`. It takes `label`, `meta`
and `pages`, in place of an `index.tsx`. The folder's own path is then a 404, unless there is an `index.mdx` too.

A project with no Vite config gets `@expressive/mdx`'s plugin added when it is installed; with one, add `mdx()` from
`@expressive/mdx/vite` to it.

JSX compiles against `@expressive/web`'s runtime, which is `@expressive/dom`'s. Set
`"jsxImportSource": "@expressive/web"` in the app's tsconfig; the types carry dom's `Model`
augmentation (`Model.get()` and friends), so nothing else is needed. JSX source an app imports from
another package, as in a monorepo, takes the same `jsxImportSource` in that package's tsconfig.

The tsconfig's `include` must list `api/`, `index.ts` and `index.dev.ts` beside `app/` - nothing
imports them, so `tsc` checks them only through `include`. Add any folder they import from too:

```json
{ "include": ["app", "api", "index.ts", "index.dev.ts", "env.d.ts"] }
```

## Route modules

A route module's `default` export is its route - the only export that counts.

- A function, or a `Component` class from `@expressive/mvc`: a page - a leaf's, or on a folder's
  `index` the folder's own path alone. It never frames: the routes below its folder render without
  it, inside the nearest Route above. It takes the params on its path as props, each typed as the
  `[name]` module's Route declares it, else a string - `({ id }: { id: string })`. Its state is its own.
- A class extending `Route` from `@expressive/web`: the route and its level's state - fields,
  `new()` and methods as on any Component; `X.get()` finds it below. Only a Route frames: its
  `Frame` wraps the routes below, and its `Index` is its own path. A Route with only fields is a
  state or guard level with no frame of its own.
- Anything else - a plain `Model` class, a class extending the `Route` of a second installed copy
  of `@expressive/url`, a non-function - fails generation. A leaf without a default fails; an
  `index` without one passes its folder through.
- `Page`, `Layout`, `Loading`, `Catch`, `Params`, `label`, `paths` or `Router` exported by name fails
  generation, naming each replacement below - as does a `params` field on a Route.

A Route renders through hooks, each bound to the Route - they read its fields, params
included, and re-render when those change:

| Hook | Shows |
| --- | --- |
| `Frame({ children })` | Wraps what the level shows. `children` is what the Route resolved to: its `Index`, the matched file route below, or its `Default`. In development, a `Frame` that ignores `children` - never reads them, nor places the matched file route below - warns once per class - reading counts, so a `Frame` that shows them only sometimes should take `{ children }` in its signature. None warns at its own path or under an overridden `render()`. |
| `Index()` | The Route's own path - a leaf Route's whole page. Under a rest param, the paths below that no file route matches too. |
| `Default({ path })` | Inside `Frame`, where nothing below the Route matches - an unmatched path, or a `NotFound` thrown below. `path` is the unmatched rest. Not overridden, the `NotFound` goes up to the next Route's, ending at the root's plain 404. |
| `Fallback()` | Inside `Frame` while what it wraps suspends; in place of the Route while its own data does. |
| `Catch({ error })` | Any other error from the Route or below, in place of the Route, until the path changes or `this.reset()`. |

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

Paths are files. Any other path is served as the app with a 404 status, and the nearest `Default`
renders it. A `Default` may throw `Redirect` - its `path` maps old addresses to new ones.

- A Route is built when its route enters, with its params applied before `new()`. A param change
  rebuilds it and leaving destroys it. Its effects start in the browser only.
- Guard in `new()`: throw `Redirect` or `NotFound`. Data a page needs before it shows is a required
  field, `set(fn, true)`, read while rendering - its route holds in-app navigation until it
  resolves and shows `Fallback` on a cold load; a rejection reaches `Catch`. `new()` runs once per
  instance, so read a session while rendering when the page must react to it.
- `reset()` builds the Route again where it stands: a fresh instance, `new()` and required fields
  run again, the routes below remount. Override it to work first and call `super.reset()`, or to
  refresh in place.
- A member beats its hook: a Route declaring `catch(error)` never shows `Default` or `Catch`; a
  `fallback` field covers the Route's own data in place of `Fallback`. `catch()` may set
  `this.fallback` and return a promise to hold it until it settles.
- Throw `Redirect` or `NotFound` while a route decides - in render, `new()` or a required field.
  From an event handler or effect, navigate with `Route.get().go(path)`. A `Redirect` to another
  origin, or to a path no route serves, loads it in full.
- `label` names the route for breadcrumbs (`Route.get().parent.label`).
- `static paths()` lists, below a required or rest param, the paths a build prerenders.
- `Route` is `@expressive/url`'s own class. Its hooks, `pages` and `reset()` work only on the Route a
  file exports; one rendered in code ignores them, and development warns once per class.
- Write hooks as methods. An arrow field sees `this` but doesn't subscribe to what it reads.
- Style a hook by its key in the Route's map: `style(Blog, { _Frame: { … }, _Index: { … } })`.

`render()`, overridden, routes by hand - the hooks go unused unless it places them
(`<this.Index />`). `this.children` is the matched file route below. Code routes
(`<Route to="x" as={X} />`, or `to` with content) belong only there; development warns of them in
`Frame`, `Index` or `Default`, and of a placement in `Index` or `Default`, which places nothing.
The server never sees them: a cold load of one gets a 404 status
and the app routes it.

Placement: `<Route to="notes" label="Notes" />` - no `as`, no content - in `Frame` or `render()`
mounts the file route `notes` there instead of in `children`. A name with no file route fails in the
browser, naming the file routes there.

Generation imports every route module in Node to read its params' fields and `label` off `new X()` - keep
browser globals out of module scope and field initialisers. In dev it runs in the dev server, under
the app's whole Vite config, and re-runs what an edit changed as Vite's module graph tracks it -
`import.meta.glob` and plugins' watched files included. A build reads `vite.config.ts`
and applies the plugins a build applies (by their `apply`) but the host's own, without their
`buildEnd` or `closeBundle`; `.env` values reach `import.meta.env.NAME` there. `api/` imports load
empty but for a blank class per class they export by name, and stylesheets empty - a CSS module's class
names read as their keys.

Hot reload keeps a Route and its state through edits to `render()`, its hooks and methods; an edit
to `new()` rebuilds it, and an edit to fields reloads the page.

Each module but the root is its own chunk, loaded on first entry - the `Fallback` above covers it.

## Params

A param is a folder or file named `[name]` in `app/` - navigation info, not state: where the user
is now. Static names beside it win, so each level keeps its list, its other pages and its detail in
one folder:

```
app/(order)/index.tsx         /order           the list - a function, so /order/7 renders without it
app/(order)/(new).tsx         /order/new       not an id
app/(order)/[id]/index.tsx    /order/:id       the detail's Route, framing what's below
app/(order)/[id]/(log).tsx    /order/:id/log
app/(order)/[id]/status.ts    -                support for the detail, in its own folder
app/(docs)/[...rest].tsx      /docs/*          a rest param: the path below, as string[]
```

A route takes the params on its path - its own and those above it - as props. A Route class declares
the ones it uses as fields, and the field's initial value sets the param's type and default:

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
// app/(order)/index.tsx - /order alone: a function frames nothing, so the detail below never shows it
import { Link } from "@expressive/web";

export default () => (
  <>
    <h1>Orders</h1>
    <Link to="/order/7">Order 7</Link>
  </>
);
```

```tsx
// app/(room)/[id]/(notes).tsx
export default ({ id }: { id: string }) => <h1>Notes for {id}</h1>;
```

```ts
id = "";                    // required: /room/7 → "7"; /room is a 404
id = "new";                 // /room/7 → "7"; /room → "new"
page = 1;                   // /list → 1; /list/3 → 3; /list/x is a 404
rest: string[] = [];        // [...rest]: /docs → []; /docs/a/b → ["a", "b"]
```

- `""` or `0` means the URL must supply the segment. Any other value is what the bare path gets -
  a `[name]` with a default can't sit beside its folder's `index`, which serves that path too.
- The `[name]` module sets the param's type and default - `[id].tsx`, or `[id]/index.tsx` for a
  folder. Every route on its path gets it so: a function page below `[id]/index.tsx` with `id = 0`
  gets a number. With no Route field there - a function, or no `index` - it is a required string.
- A route below a param declares it with the same type, or leaves it out - `id = 0` above and
  `id = ""` below fails generation, naming the module that sets it, as does any other value for
  that field (`id = false`, `id = null`). `Room.get().id` reads it from the Route that declares it,
  too.
- Values arrive decoded, in `app/` and `api/` alike - `/order/a%20b` gives `"a b"`, and each
  segment of a rest decodes alone, so `%2F` stays inside it. A segment that doesn't decode (`%ZZ`)
  arrives as written. Static names and number checks see the decoded value, so `/%73hop` is the
  static `shop`, never a param.
- One param per folder; a name used twice on one path fails. A rest param takes the rest of the
  path: its folder holds `index` alone.
- A static name wins over a param at its level, so a param can't take a static sibling's name.
- A param change builds the Route again - a new id is a new page. A default serves the bare path
  and the param path alike, as separate visits. `this.go({ id })`, while the route matches, goes
  to the route's own path with it, defaults filled; an empty, `.` or `..` value throws, as a URL
  would drop it.
- A number that doesn't convert, or a missing required segment, doesn't match - the nearest
  `Default` above shows the 404.
- Typechecking can't see a param's folder: renaming `[id]` to `[key]` leaves a stale `id` field to
  read its default, so rename the fields with the folder.

`api/` declares params the same way, read on `this` by its handlers and gates - see
[api/ routes](#api-routes).

## Start here

**1. A page.** `app/(about).tsx` is a route. `expressive dev` serves it, and a deep link or a
refresh on `/about` loads the right page.

```tsx
// app/(about).tsx
export default () => <h1>About</h1>;
```

**2. A server function.** An async function exported from a plain module in `api/` runs on the
server. The page imports it like any module and gets a typed call - [Calls](#calls).

```ts
// api/tally.ts
let total = 0;
export async function add(by: number) { return (total += by); }
```

```tsx
// app/(tally).tsx
import { Component } from "@expressive/mvc";
import { add } from "../api/tally";

export default class Tally extends Component {
  total = 0;

  render() {
    return <button onClick={async () => (this.total = await add(1))}>Total: {this.total}</button>;
  }
}
```

**3. HTTP routes.** `api/(hello).ts` answers `GET /api/hello`; a returned object is JSON.

```ts
// api/(hello).ts
export const GET = () => ({ hello: "world" });
```

**4. Gates.** A folder's `index.ts` default-exports a gate. It runs before every route and call in
the folder, and those named for it beside the folder - throw to refuse.

```ts
// api/admin/index.ts
import { Current, Forbidden } from "@expressive/web/server";

export default () => {
  if (Current.get().cookies.admin !== "root") throw new Forbidden("Admins only.");
};
```

**5. Middleware.** `index.ts` configures the server. `handle` runs around every request - calls,
`api/` routes, pages and files - [handle](#handle).

```ts
// index.ts
import { config } from "@expressive/web";

export default config({
  handle: ({ next }) => db.session(() => next()),
});
```

## Server

A project with `api/` and no `app/` or `app.tsx` is a server alone. Its [routes](#api-routes), gates,
`handle` and `public/` files work as they do beside pages, and any other path is a 404. The build writes no
client code. Only [calls](#calls) need pages: a function is served because the client imports it, so
without a client, write an HTTP route.

`index.ts` runs on the server - in dev on Vite's module runner, in production inside
`dist/server/index.js`, which serves `dist/client` (with `public/`, copied only there) and the shell
for client routes, as [handle](#handle) details. Its default export is `config({ ... })` from `@expressive/web`,
an identity function that types the settings: `target`, `port` and `handle`. Any other key fails
the dev server and the build by name.

### Server entry

Without a `server.ts`, the build writes a default `dist/server/index.js`: on Node, a server for
the app on the variable `PORT`, else `port`, else 3000; on the fetch target, a module exporting the
app and `index.ts`'s named exports. On `SIGTERM` or `SIGINT` the Node server takes no more requests, gives those it has up to
five seconds, and exits. A `server.ts` handles both itself.

A root `server.ts` beside `index.ts` replaces it - the build bundles it as `dist/server/index.js`,
keeping its exports. It imports the app - `handle`, `api/` calls and routes, pages and the shell,
what the default entry serves - in one of two shapes:

- `@expressive/web/fetch`: `{ fetch(request, env?, ctx?) }`. The name is the interface, not the
  deploy target - Bun on the node target imports it too. Pages and files come from `env.ASSETS` on
  the fetch target, from `dist/client` on Node.
- `@expressive/web/node`: a Node request listener, `(req, res)`, over `dist/client`. Node target
  only. It answers every request - as Express middleware, `express().use(handler)`, nothing after
  it runs. A request it cannot read gets 400.

On Node, `env` is the host's - a plain object; anything else is ignored - over `process.env` and
`.env`.

- `target` still picks the bundling: Node keeps `node_modules` installed, fetch bundles every
  dependency.
- Only the server build has them. A client import fails the build; under `expressive dev`, any
  import fails - dev serves the app itself and never runs `server.ts`. Elsewhere, such as a unit
  test, they throw.
- On Node, `dist/server/index.js` fills `process.env` from `.env` (unless `--no-env`), then loads
  `server.ts` and re-exports its default. Other exports stay in the bundled `app.js`.
- `node dist/server/index.js` serves only what `server.ts` starts - with `export default app` alone it
  exits. That form is for hosts that serve a default export, such as Bun.
- A `server.ts` importing neither builds with a warning - it serves none of the app.

Node:

```ts
// server.ts
import { createServer } from "node:http";
import handler from "@expressive/web/node";

createServer(handler).listen(8080);
```

Bun serves a default export with `fetch` - `bun dist/server/index.js`, on Bun's port (`PORT`, else
3000), not `settings.port`. Bun passes its `Server` as `env`, which the app ignores:

```ts
// server.ts
import app from "@expressive/web/fetch";

export default app;
```

Workers spread the app beside platform handlers - see Deploying to a fetch host.

### handle

`handle({ request, env, ctx, next, settle })` is fetch middleware around every request the host forwards:
`api/` calls and routes, pages and static files. Return a `Response` to answer, or nothing to pass. `next()`
runs the app below and resolves its reply - to return, rewrite or wrap:

```ts
// index.ts
import { config } from "@expressive/web";
import { db } from "./db";

export default config({
  handle: ({ next }) => db.session(() => next()),
});
```

- Returning nothing passes through `next()`'s reply if it was called, else calls it. Anything else
  returned throws. `next()` runs once, and only until `handle` returns.
- Returning nothing suits a `handle` that doesn't wrap the app - a check, a log line. A `handle`
  that wraps it (a session, a transaction) must `return next()` inside the wrapper and return the
  wrapper's result. Otherwise the app runs after the wrapper has closed, and fails with the
  wrapper's own error (dev warns once when a 5xx follows a `handle` that returned nothing):

  ```ts
  // right - the app runs inside the session, which stays open until the reply
  handle: ({ next }) => db.session(() => next()),

  // wrong - next() is never called inside the session, and nothing is returned, so the app
  // runs after handle returned, once the session has closed
  handle: async ({ next }) => {
    await db.session(async () => audit());
  },
  ```
- `next(request)` forwards a rewritten request. Anything other than a `Request` throws, so a wrapper
  that calls back with its own value (`db.transaction(next)`) fails loudly - wrap it: `() => next()`.
  A transaction so wrapped rolls back when a gate, route or call below throws, and the
  error reply is still sent. A query in it after that throws, and answers 500 in place of that reply: guard it
  with `if (reply.ok)`, and log a failure outside the transaction. A thrown `Redirect`
  commits, and so does a returned `Response`, whatever its status.
  To read the body and still pass it on, read `request.clone()`.
- `next()` resolves a `Response` with mutable headers (a 101 upgrade as is); a throw below resolves
  its error reply rather than rejecting. A reply `handle` discards has its body cancelled.
- `handle` runs outside the request's scope: `Current`, `Cookies` and `get(Model)` throw there, and
  work inside `next()` - `db.session(() => next())` encloses all of it. Cookies go out on the `Response` it
  returns; work after the reply goes through `ctx.waitUntil`, or `Current.get().background(task)` below.
- `settle(reply)` sends the reply at once, and resolves when its body has ended and all work handed to
  `send`, `background` or `ctx.waitUntil` has settled. Use it wherever `handle` gives a session its own client:

  ```ts
  async handle({ next, settle }) {
    const client = new pg.Client(process.env.DATABASE_URL);

    await client.connect();

    try {
      await db.session(() => settle(next()), client);
    }
    finally {
      await client.end();
    }
  },
  ```

  The session ends with its function, so with a plain `next()` that work outlives it, and its client. A body
  the client stops reading ends there (Bun reports it only for a request without a body); a static file's isn't waited for. Don't wrap it in a
  transaction, which would commit after the reply has left.
- A thrown `HttpError` answers its status - on a call as the call's error, else JSON `{ message }`
  (`Redirect` sets `Location`). On a call, an `Error` class a plain module exports crosses the same
  way. Anything else is logged and answered with a 500 whose message shows in dev only.
- Below `handle`: an `api/` call or route under `/api` (below), else the page or file - on Node, the file or `<path>/index.html` from
  `dist/client`; on the `fetch` target, from `assets` (`env.ASSETS` by default); in dev, the file
  or `<path>/index.html` from `public/`. Else the shell (`200.html`, else `index.html`) for a GET or HEAD outside `build.assetsDir`:
  with 200 on a path a page route matches, with 404 for a navigation (`accept` has `text/html`) no
  route matches, so the app shows the nearest `Default`. Anything else is a bare 404, so a stale chunk
  never comes back as HTML; a built app answers other methods than GET and HEAD with 404 too. A
  single-file app (`app.tsx`) gets the shell with 200 for every navigation. The page routes are
  the `app/` route modules with a `default`, at the patterns their `[name]` folders and files
  give - a rest param's below it. Paths are files: any other navigation - a code route in a `render()`, a path below a
  `Default` - gets the shell with 404 and the app renders it; another request there gets the bare
  404.
- With a non-root Vite `base`, all of `api/` serves under `<base>api` and `_` module calls under
  `<base>`; pages don't route under one yet.
- In dev, Vite's own requests skip it: paths outside `base`, `/@vite/*`, `/@id/*`, `/@fs/*`,
  `/node_modules/*`, `/.expressive/*` other than calls, `/__inspect`, `/__open-in-editor`,
  `server.proxy`'s prefixes, the bare `?import`, `?url` and `?raw` flags, and source files under
  the root outside `public/`. Calls - `api/`'s and `_` modules' - and `/api` paths never skip it. A request it passes that is neither a file nor a navigation goes on to
  Vite's middlewares, with the headers `handle` added and the request it forwarded.
- A navigation never reaches a later middleware - dev answers it with the shell first. A Vite plugin
  in `vite.config.ts` that serves pages from its own `configureServer` middleware needs
  `enforce: "pre"` to run ahead of dev's.

`env` is the request's bindings - see env and index.dev.ts, below.

`compose(settings)` from `@expressive/web/server` builds the app without a server, for tests of
`handle` - pages come from a stubbed `assets`, and options `env` and `ctx` stand in for the host's:

```ts
import { compose } from "@expressive/web/server";
import settings from "../index.ts";

const app = compose(settings);
const page = await app(new Request("http://x/invite/abc"), { assets: { fetch: async () => new Response(shell) } });
```

It composes no `api/` routes. Test a route's logic by moving it into a function of
plain arguments - a helper beside the route - which the route calls with what it reads:

```ts
// api/store.ts
export const photo = (id: string) => db.photos.find(id);

// api/photo/[id].ts
import { photo } from "../store";
export function GET(this: { id: string }) { return photo(this.id); }

// api/store.test.ts
expect(await photo("7")).toMatchObject({ id: "7" });
```

### api/ routes

A root `api/` folder beside `app/` holds server code, served under `/api`:

```
api/(logout).ts       /api/logout - an HTTP route
api/photo/[id].ts     /api/photo/:id - a param
api/docs/[...path].ts /api/docs/* - a rest param
api/(auth).ts         /api/auth and everything below it, with a default
api/account.ts        plain code - the calls the app imports, at /api/account/<name>
api/account/index.ts  default: the gate for account/, (account).ts and account.ts; the rest plain code
api/store.ts          plain code - a helper, never served
```

`(name).ts` is an HTTP route and the only module in the URL tree. It may export helpers for other
server modules, but the client imports only its types, and an export differing from a served name
only by case (`post`), or `HEAD`, fails.
Any other file is plain code that exports anything; only the async functions the app imports from
it are served, as calls. An `index.ts` is plain code too, except that its `default` is its folder's gate -
`api/account/index.ts`'s calls are at `/api/account/<name>`, as `account.ts`'s are. Folders are plain: `api/account/(me).ts` serves `/api/account/me`, and
the route at `/api/account` is `api/(account).ts` beside the folder. `*.test.*`,
`*.spec.*` and `.d.ts` files are skipped. Routes take no parameters - they read the request from
`Current`, and URL params on `this`:

```ts
// api/photo/[id].ts
import { photo } from "../store";

export function GET(this: { id: string }) {
  return photo(this.id);
}

// api/(hook).ts
export async function POST() {
  const { json, send } = Current.get();
  const event = await json();

  await send(200);
  await record(event); // after-work: runs once the reply has left
}
```

- `GET`, `POST`, `PUT`, `PATCH`, `DELETE` and `OPTIONS` answer that method on the route's path.
  A returned value is the reply: a `Response` as is, a plain object or array as JSON, a string as
  text, nothing as 204. HEAD runs `GET` and drops the body. Another method gets 405 with `Allow`.
  Nothing answers OPTIONS for you, in dev or built - CORS and preflight go in `handle` or a folder
  gate. Set Vite's `server.cors` to have dev answer it.
- HEAD runs `GET` in full, side effects included, and browsers and crawlers prefetch GETs - so
  keep anything that changes state off `GET`. A logout is `POST`.
- A route or gate that throws anything but an `HttpError` answers a logged 500 - its message shows
  in dev only, as with `handle`.
- A route's `default` answers every method on its path, and below it wherever no deeper route
  matches - the rest in `Current.get().params["*"]`. It is a catch-all, and the place to mount a
  fetch handler. The default returns the handler, which is called with `(request, env, ctx)`:

  ```ts
  // api/(legacy).ts - /api/legacy and /api/legacy/*
  export default () => legacy.fetch;
  ```

  The path is not rewritten: the handler sees `/api/legacy/users/1`, so the mounted app needs its
  base path. A `fetch` that needs `this` goes bound: `() => app.fetch.bind(app)`.
- A folder's `index.ts` default-exports its gate. It runs before every route and call in the folder
  and below, and the route and calls named for the folder beside it, outermost first - for paths no
  route matches too. Return nothing to pass, throw to refuse - returning
  anything else, `true` and `false` included, refuses with a logged 500 that names the gate.
  An `HttpError` answers its status as JSON
  `{ message }`, anything else a logged 500. Return a `Response` or a fetch handler to answer;
  `Current.get().next()` runs everything below and resolves its reply, to wrap it. Models the gate
  activates are found by `X.get()` below it until the request ends. A gate sees its own folder's
  params; a route sees the full match's. Verbs in an `index.ts` fail, and so does one with no
  `default` that exports anything but calls, classes and types for pages - `export const gate`, say, or `defualt`. Dev
  refuses its folder's requests until it is fixed. One with calls alone, or that re-exports from
  another module, is taken to have no gate.
- A path no route serves - a plain module's or a gate's included - is a JSON 404, never the shell.
- Matching is exact and case-sensitive, on decoded segments. A fixed name beats a param, which beats
  a rest param or a `default`, and a segment never backtracks. A malformed `%` escape is a 400. An
  empty segment never matches, except inside a rest after its first.
- A `[name]` file is a route at that param, a `[name]/` folder holds the routes, calls and gate
  below it, and `[...name].ts` is a route taking the rest of the path - a rest folder fails. Names
  follow `app/`'s rules: one param per folder - `[id].ts` and `[id]/` are one - none named twice
  on one path, each an identifier.
- Handlers and gates get the params matched on their path as `this` - their own and those above -
  typed by the author: `export function GET(this: { id: string })`. Write them as functions; an
  arrow ignores `this`. Every value is a decoded string, as in `app/`, and a rest a `string[]` of
  its decoded segments - there are no field
  initialisers to read, so no numbers and no defaults: check a number yourself and throw
  `NotFound`, and serve a bare path from its own route (`api/(page).ts` beside `api/page/[n].ts`).
- `Current.get().params` stays: the raw match, untyped, with a catch-all's rest in `"*"`.
- Params arrive decoded, slashes included (`%2F` is `/`) - never join one onto a file path.

#### Calls

An async function the app imports from a plain module in `api/` is a call; the app may import the
module's `Error` subclasses and types too. It gets a typed stub, and the function runs on the server:

```ts
// api/account/index.ts - the gate for account/, (account).ts and account.ts
export default () => void Session.new();

// api/(account).ts - GET /api/account
export const GET = () => Session.get().user;

// api/account.ts - calls
export class Taken extends Error {
  status = 409;
}

export async function rename(name: string) {
  if (await db.user.exists(name)) throw new Taken(`${name} is taken.`);
  return db.user.rename(name);
}

// app/(me).tsx
import { rename, Taken } from "../api/account";
```

- A call is a `POST` to its module's path plus its name - `rename` in `api/account.ts` posts to
  `/api/account/rename` - with `content-type: application/json` and a JSON object of arguments by
  parameter name. One destructured parameter is the body itself; a rest parameter is one key
  holding an array; no parameters, no body. The reply is the value as JSON, 204 for `undefined`, or
  an error as `application/problem+json` with `type` naming its class.
- A call refuses a method other than `POST` (405), a content-type other than `application/json`
  (415) and `Sec-Fetch-Site: cross-site` (403). Parameter names are part of the wire.
- `Date`, `Map`, `Set`, `BigInt` and bytes cross both ways as themselves, tagged in the JSON.
- A plain module's path is never a route; `(name).ts` beside it serves that. Importing a call named
  like a route in its folder fails dev and the build.
- The folder gates run before a call as before a route: a refusal rejects the call with the gate's
  error, Models a gate activates are found by `X.get()` in the call, and `next` wraps it.
- An `Error` subclass a plain module exports crosses with the calls: thrown on the server, it
  rejects on the client as the same class, its fields kept - one a gate throws too. Any other
  error is logged on the server and rejects as a 500 whose message shows in dev only. A gate that
  answers a call with its own `Response` rejects it with an `HttpError` of that status.
- Only the calls client code imports are callable, in dev as in the build; an unimported export is
  no endpoint. Dev registers them as it transforms the importing module, so a call nothing has
  imported yet answers 404. A namespace import, `export *` or a dynamic `import()` takes every call
  of the module.
- The server build takes a plain module only through what reaches it: a route's or gate's import,
  or the calls and error classes the client imports, by name, so the rest of it tree-shakes. A plain
  module nothing reaches - fixtures, dev tooling - is not in the server bundle.
- A plain module's calls sit on static paths: importing a call below a `[name]` folder fails dev and
  the build. A `_` module's calls may take params - see below.
- The client may import a plain module's async functions, `Error` subclasses and types - any other
  name fails - and only types from a route.
- A module may re-export calls and classes of other `api/` modules, an `index.ts` collecting
  them for the app say: `export * as orders from "./orders"`, `export { search } from "./catalog"`
  or `export *`. Each is served where it is declared, under that module's gates, and only once the
  client imports it.
- A class extending one a package's `rpc-runtime` exports is imported too: the page gets the
  package's client class, and each use is one call to the server's class, under the folder's gates.
  Only a class the client imports by name is served - in dev, a page of a plugin's file type, `.mdx`
  say, takes every one of a module it imports directly. An import nothing uses counts, so take a class used
  only as a type with `import type`. It lives in a plain module, an `index.ts` or a
  `_` module - one in a route stays on the server - and, in `api/`, on a static path. The
  contract is `@expressive/rpc`'s, under "Classes from a package".
- Entities of `@expressive/sql`, `@expressive/postgres` and `@expressive/orm` are such classes, so a
  page can query and write a table without a function between:

  ```ts
  // api/notes.ts
  import { SQLiteConnection, Type, str } from "@expressive/sql";

  export class Note extends Type {
    text = str();

    protected static read() { return true; } // every row, to anyone
    protected static write(op: string) { return op == "insert"; }
  }

  export const db = await SQLiteConnection.new({ Note }, "app.db"); // awaited, creates missing tables

  // app/(notes)/index.tsx
  import { Note } from "../../api/notes";

  await Note.insert({ text: "Hello" });
  const recent = await Note.query({}, 20);
  ```

  A class's `read` and `write` rules are its access control - with neither, nothing is served. A gate
  covers only requests to the class behind it, and a request to one class can reach the others of its
  connection, so give every class rules. `@expressive/orm`'s guide has the rest, under "From a server module".

`Current` (from `@expressive/web/server`) is the request in progress, readable from any server
Model or function in a call, a gate or a route: `.url`, `.cookies`, `.request`, `.params`, `.env`,
and `setHeader` for the reply. Gates and routes also read the body and reply through it - `json()`,
`text()`, `send()` and `ctx`. For cookies, extend `Cookies` from the same entry with a field for each:
`AppCookies.get()` reads the request's, and `AppCookies.set({ ... })` sends them with the reply.

To guard a page, give its Route a required field that awaits a call - the call's folder gates run
first, so a refusal stops the page before it renders. A `Redirect` (or a subclass) navigates; any
other error reaches `Catch`.

The dev server and the build fail on:

- a route with no verbs and no `default`, or both; a class gate;
- a route re-exporting with `export *` (the build only);
- verbs in a plain module or an `index.ts`;
- an `export const Params` on a route or gate, naming the `[name]` that replaced it;
- a `(name)/` folder, a param it can't name or a `[...name]/` folder, or a name starting with `:` or
  `*`; two of a kind on one path (`api/(dev).ts` and `api/(dev).tsx`);
- one error class name exported by a gate and a route on one path - the build fails; dev logs it on
  save;
- `app/(api)/`, `app/(api).tsx` or `public/api/` beside `api/`, in any case;
- a client module importing, through an alias too, anything but types from a route, or
  from a plain module a name that isn't an async function or `Error` class, a call below a `[name]`
  folder, a call named like a route in its folder, or an error class or call another module on
  its path exports too.

In dev, routes load on the module runner per request, so an edit to a route or a helper it imports
lands on the next one; a file added, removed or renamed under `api/` is picked up as well. The edit
runs its file and the files importing it again, no others: variables there start over, while Models made
at a file's top level with `X.new()` keep their state unless their fields change. `api/` routes are never
prerendered.

### `_` modules

Server code a route uses can sit in its folder. In a route folder or `app/` itself, `_index.ts` is
the folder's server module and `_name.ts` a named one. A `_` module is one file - support code it
needs goes in `api/`.

```
app/(admin)/
  index.tsx
  _index.ts           default: gate; other async exports: calls at POST /admin/<name>
  _report.ts          named: calls at POST /admin/report/<name>
  (claims)/ ...
```

```ts
// app/(admin)/_index.ts
export default () => void Session.new(); // gates every call in (admin)/ and below

export class Taken extends Error { status = 409; }

export async function rename(id: string, name: string) {
  if (await db.user.exists(name)) throw new Taken(`${name} is taken.`);
  return db.user.rename(id, name);
}

// app/(admin)/index.tsx
import { rename, Taken } from "./_index";
```

- An async export the client imports is a call, exactly as from a plain `api/` module - same wire,
  same stubs, only imported calls served, `Error` classes crossing by id, types free. `rename`
  above is `POST /admin/rename`; `monthly` in `_report.ts` is `POST /admin/report/monthly`. The
  client imports nothing else from a `_` module.
- A named module's name is free - it needs no route of its name, and a folder may hold several. A
  `_name.ts` beside a leaf `(name).tsx` is fine, but not beside a `(name)/` folder: that folder's
  server module is `(name)/_index.ts`.
- A `_` module's `default` is a gate, never a call - a re-exported one too (`export { default } from
  "../../api/gate"`), though `export *` carries no default: `_index.ts`'s gates every call in its
  folder and below, a named module's only its own. Gates run outermost first - `app/_index.ts`'s
  first - before every call, each time, with `api/` gates' semantics: return nothing to pass, throw to refuse
  (an `HttpError` answers its status), `next` wraps, and Models a gate activates are `X.get()`-able
  in the call. Nothing runs on a page load - guard a page from its Route as for `api/` calls.
  `api/index.ts` does not gate `_` calls.
- A `_` module may be imported directly only from its own folder and below - client and server code
  alike, `api/` included, and any spelling of the path too. A build holds `index.html` to it as
  well; dev can't, since Vite gives every module request `index.html` as its importer. So `(claim).tsx` may import a sibling
  `./_report`; to keep a module to one route, give the route a folder and put it in
  `(route)/_index.ts`. Shared server code goes in `api/`. The check is on direct imports: a plain
  module in the folder can re-export a `_` module's calls further out. That opens nothing - the
  client still gets only stubs, and the gates still run - so gates, not the import rule, are the
  security boundary.
- Pages answer GET, calls POST, so a call never shadows a page; any other method on a page path is
  answered as before. Pages and calls are served by one server, in dev and from either build target.
- `_` modules are stubbed at generation and in prerendering, and never bundled for the client - a
  worker's imports from `_` modules and `api/` are stubs too, under the same rules.
- Server scripts - `_` modules, and `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.mts` and `.cts`
  files under `api/` - never reach the client through Vite's module graph, emitted assets or asset
  inlining: the client build and every worker build fail if one would. That covers a `_` file or an
  `api/` file as a chunk module or an emitted asset (`new URL(..., import.meta.url)`, a CSS `url()`,
  an `<img>` in `index.html` - "dist would carry api/x.svg - ..."), and a server script inlined as a
  base64 `data:` URI (Vite's inlining) in JS, CSS or HTML output ("dist would carry app/_index.ts
  inlined in assets/index-x.css - ...").
- Outside the guarantee: style preprocessors that read files themselves (Less `@import (inline)` or
  `data-uri()`, `@import` and `composes` in general), plugins that read files and emit their own
  output, and `publicDir`. Other `api/` files are kept out of chunks and emitted assets, but keep
  server-only data in scripts.
- A `_` module is an ES module: `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs` or `.mts`. A `_name.cjs` or
  `_name.cts` fails generation - CommonJS can't be stubbed.
- A style file named `_name.css` (or `.scss`, `.sass`, `.less`, `.styl`, ...) is a plain file, not a `_`
  module, so Sass partials work anywhere in `app/`.
- A `_` default that isn't a function at runtime refuses every call it would gate with a 500, in dev
  and either build.
- A `_` module in a `[name]/` folder is served at its real path, each param a segment -
  `(order)/[id]/_index.ts`'s `total` is `POST /order/:id/total`, and `_notes.ts` beside it serves
  `POST /order/:id/notes/<call>`. Its calls and its default gate read the matched params on `this`, as
  strings; gates above run outermost first, each with its own level's params on `this`. The client
  fills each param from the page's path as the call is made - a call after an `await` goes to the
  page the user is on by then, and one made before a navigation to the page it was made on - and a
  call made outside the folder's pages rejects, naming the param it lacks. Param paths are
  page-only: called anywhere else, a worker included, one rejects, and other calls go out as they
  are. Give a call a bare overload so the client calls it without `this`:

  ```ts
  // app/(order)/[id]/_index.ts
  export default function (this: { id: string }) {
    if (!mine(this.id)) throw new Forbidden("Not your order.");
  }

  export async function total(): Promise<number>;

  export async function total(this: { id: string }) {
    return sum(this.id);
  }
  ```

  Params on `this` are client input: decoded, unvalidated, any string - `/` and `..` included. A
  page's `id = 0` doesn't constrain the call's path, and `POST /order/new/total` reaches `[id]`'s
  `total` with `id` `"new"` - check them as you would any argument.

  A `_` module in a `[...name]/` folder fails generation - the rest of the path leaves its calls none. A
  param never collides with `/api` or `build.assetsDir`: a static name wins over a param, as for pages.
  So a module beside the param folder whose path and call a param path also serves fails the build -
  `(vault)/_ledger.ts`'s `x` beside `(vault)/[id]/_index.ts`'s `x` would answer `/vault/ledger/x`,
  which the `[id]` page "ledger" calls. A folder that routes a page is no such module: with an
  index, `(order)/(new)/` is never `[id]`'s "new", so its `save` may share `[id]`'s name.
- Generation fails on: `(_name)`; any `_` folder - a module is one file; `_.ts` (the folder's module
  is `_index.ts`); a module or route name holding `"`, `:`, `*`, `#`, `?`, `%` or `\`, which would break its path; a `_` file in a plain folder (it has no address); a `_` file that isn't an ES
  module script; two `_` modules on one path (`_index.ts` and `_index.tsx`); a link anywhere under
  `app/`, file or folder, wherever it points - move the files in; a folder under `app/` that can't be
  read. Generation skips dotfiles, `node_modules` and tests, links among them too.
- The build fails on a `_` module that breaks a rule of its own: `_name.ts` beside a `(name)/` folder;
  a call under `/api` beside an `api/` folder, or under `build.assetsDir` - every segment compared,
  the message naming the folder, module or call to rename; a class gate; a
  gate with no call or remote class at or below it; a module that doesn't parse. A `_index.ts` call named like a
  sibling module or route is fine - `POST /admin/report` is not `POST /admin/report/<name>`, and
  pages answer GET. The build also fails on a problem in a `_` module nothing imports, as for `api/`.
- Privacy follows a file's real path: a hard link is a path of its own, so one without a `_` name is
  an ordinary client file - importing it, `?raw` included, ships it, though inlining it as a `data:`
  URI fails the build when its bytes match a server script.

In dev, an edit to a `_` module re-registers its calls, and one added or removed is picked up. A save
under `app/` logs what is wrong with each `_` module, once. A module that breaks a rule serves
nothing: a call at or below its path - below a broken gate, every call it would gate - answers a 500
naming the problem, while pages, the other modules, `handle` and every POST that isn't a call keep
working. A broken module's gate refuses inside dispatch, so a `handle` that rewrites the URL reaches it
too. Its own calls have no route; they are told apart by the names it exports, as last scanned - read
from its text when it doesn't parse - and while generation fails, the last listing's calls answer its
error. A call is unknown, and passes on, when it was added since, or when generation broke before the
session's first POST. A link added under
`app/` fails generation on the next change. Every request for a `_` file - its path, `/@fs/`,
`/@id/`, any query - answers 404, a module's stub aside.

### env and index.dev.ts

`handle`'s `env` and `Current.get().env` hold the request's bindings:

- On the `fetch` target: the host's `env` object, as is.
- On Node and in dev: a read-only view over `process.env`, the `.env` files and (in dev) what
  `index.dev.ts`'s `env()` returns.

Live objects from `env()`, such as a local database standing in for a host binding, always come
through. Strings from the shell or `.env` override `env()`'s strings - a production URL in
wrangler's `vars`, say - and `process.env` wins over `.env`. The keys `expressive env` writes to `env.d.ts` type `env` too.

`expressive dev` reads `index.dev.ts` in place of `index.ts` when it exists. It imports `./index`
(no extension, so the app's tsconfig needs no extra flag), sets `settings.env` and default-exports
the settings. The build never reads it, so nothing it imports reaches a bundle. `env` set in
`index.ts`, a 0.6 `bindings` export, and an `index.dev.ts` without a default export fail the dev
server and the build.

Dev calls `env()` once per server, and again only after it throws - a change to `env()` needs a
restart. A `null` or `undefined` result binds nothing.

`{ ...env }` and `Object.keys(env)` see only `env()`'s keys on Node and in dev, never `process.env`
or `.env` - read keys by name.

On Node, a database the app opens itself needs none of this: import it from a module. For a
Workers binding, see the example under Deploying to a fetch host.

### Deploying to a fetch host

`config({ target: "fetch" })` builds `dist/server/index.js` as a module with every dependency
bundled, for a host that calls its default export's `fetch(request, env, ctx)` rather than running
a server.

- Platform handlers dev does not model (`scheduled`) go in a [`server.ts`](#server-entry) default
  export beside the app's `fetch`. Dev never runs it.
- `env` is the host's second `fetch` argument, as `handle` and `Current.get().env` read it - no
  `process.env` or `.env` layer.
- Without `server.ts`, `index.ts`'s named exports are re-exported (Durable Object classes) - listed
  ones only, not `export *`; export types with `export type`. With it, `server.ts` exports them, and
  one left in `index.ts` fails the build by name.
- `index.ts` also loads in Node, at build and in dev - import a module only the host resolves lazily,
  and list it in `build.rollupOptions.external` of `vite.config.ts`. Resolve conditions go there too.
- The bundle imports `node:async_hooks` (rpc's request scope).

Cloudflare Workers with static assets, for example - a cron and a session per request on a D1
binding:

```ts
// index.ts
import { config } from "@expressive/web";
import { db } from "./db";   // SQLiteConnection.new(types) - no source
import { d1 } from "./d1";   // the app's adapter from a D1 binding to sql's Engine

declare module "@expressive/web" { interface Env { DB: D1Database } }

export default config({
  target: "fetch",
  handle: ({ env, next, settle }) => db.session(() => settle(next()), d1(env.DB)),
});
```

```ts
// server.ts
import type { Env } from "@expressive/web";
import app from "@expressive/web/fetch";
import { db } from "./db";
import { d1 } from "./d1";
import { sweep } from "./jobs";

export default {
  ...app,
  scheduled: (event: ScheduledController, env: Env) => db.session(() => sweep(), d1(env.DB)),
};
```

Pages and files come from the `ASSETS` binding, the shell included - the binding must be named
`ASSETS`. Under another name, pass it yourself:
`fetch: (request, env, ctx) => app.fetch(request, { ...env, ASSETS: env.STATIC }, ctx)`. `scheduled`
runs outside any request, so it reads the platform's `env` argument and opens its own session.

In dev, `index.dev.ts` gives `handle` the same bindings from wrangler's local platform, read from
`wrangler.jsonc`:

```ts
// index.dev.ts - read by `expressive dev` instead of index.ts; never built
import type { Env } from "@expressive/web";
import { getPlatformProxy } from "wrangler";
import settings from "./index";

settings.env = async () => (await getPlatformProxy<Env>()).env;

export default settings;
```

Strings set in the shell or `.env` win over `vars` from `wrangler.jsonc`, so a line in `.env`
overrides a production URL there for dev. `wrangler d1 migrations apply DB --local` creates the
local database's tables - dev runs no migrations.

`wrangler.jsonc` sets `"main": "dist/server/index.js"`, `"compatibility_flags": ["nodejs_compat"]`
and `"assets": { "directory": "dist/client", "binding": "ASSETS", "run_worker_first": ["/*",
"!/assets/*"] }`. Without `run_worker_first`, a request for a path with a file skips the Worker -
`handle` included. Leave `not_found_handling` unset - its single-page mode serves the
prerendered home page for client routes.

## Environment

`.env` files are built in - `@expressive/env` covers files, modes and types.

```ts
import { env } from "@expressive/web";

const db = connect(env.DATABASE_URL);
```

- `env` reads any key on the server; in the browser only `PUBLIC_` keys, read at build - any other
  throws. For another prefix, add `env({ prefix: "CLIENT" })` from `@expressive/env/vite` to
  `vite.config.ts`; it replaces the host's.
- The same files fill `process.env` in dev, during `dev build` and at the built server's boot, for
  dependencies that read it - keys already set and `NODE_ENV` are left alone. `--no-env` skips
  this; `env` reads the files either way. A script or tool outside these - or a `--no-env` app
  opting back in - calls `registerEnv()` from `@expressive/web/server` first.
- The mode is `NODE_ENV`, for client and server alike: `development` in dev, `production` for a
  build and for a built server it is unset for. Files load from the working directory, so a
  `vite.config.ts` `root` elsewhere splits the two sides.
- Run `expressive env` to write `env.d.ts` (a `prepare` script fits); dev only refreshes it when
  `.env` changes. Its keys type `env` and `Env`.

## From @expressive/dev

Pages were part of `@expressive/dev` before 0.10. Install `@expressive/web` in its place and rename the
import in every file, `jsxImportSource` and `declare module` included: each entry kept its name. In a Vite config of
your own, drop `hot()` from `@expressive/dom/vite` - `expressive()` includes it, and with both the page fails to load.
A Route's `Layout` is now `Frame`, and `_Layout` in its styles `_Frame`.

### From 0.7

| 0.7 | 0.8 |
| --- | --- |
| `app/about.tsx` - a plain name routes | `app/(about).tsx`; plain files are code |
| `app/blog/index.tsx` | `app/(blog)/index.tsx` |
| `_Button.tsx` to keep a file private | `Button.tsx` - `_` names in `app/` are server modules |
| `Page`, `Layout`, `Loading`, `Catch` exports | `default` - a function, a `Component`, or a `Route` class with `Index`, `Frame`, `Fallback`, `Catch` and `Default` |
| `export const Params = { id: "" }` in `app/` | an `[id]/` folder or `[id].tsx` file, and `id = ""` on the Route |
| `import { Params } from "."` | `{ id }` as a prop, or `import Room from "."`, then `Room.get().id` |
| `export const label`, `export const paths` | `label` field, `static paths()` |
| a folder `index` function framing the routes below | a `Route` class with `Frame({ children })` - a function `index` is the folder's own page alone |
| a class `default` (Model or Component) as route state | a `Route` class |
| a folder `Catch` handling `NotFound` | `Default({ path })` on the folder's Route |
| a root `Router` export | gone - the root renders the package's `Router` |
| `api/hello.ts` with verbs | `api/(hello).ts` |
| `api/account/index.ts` with verbs | `api/(account).ts` beside `api/account/`; an `index.ts` serves no verbs |
| `api/account.ts` with calls | unchanged |
| `export const Params = { id: "" }` in `api/` | `api/photo/[id].ts`, read as `this.id` in `GET(this: { id: string })` - always a string |
| `api/_store.ts` - private; a client import of it fails | `_` means nothing; a client import of an async function from it opens a call |

### From 0.6

| 0.6 | Now |
| --- | --- |
| `fetch` and `around` in the settings | [`handle`](#handle), around pages and static files too |
| `bindings`, or `env` in `index.ts` | `settings.env` in [`index.dev.ts`](#env-and-indexdevts) |
| `host`, `scheduled` and other members | a root [`server.ts`](#server-entry), beside the app it exports |
| `remote` in the settings | gone - a call is named by its path |
| `remote.ts` and `remote/` in `app/` | a module in [`api/`](#api-routes), or a [`_` module](#_-modules) |

## Commands

```
expressive dev                  Vite dev server with HMR and inspect's /__inspect relay
expressive dev --no-inspect     without the relay
expressive dev --port <n>       listen on <n> - over index.ts's port and Vite's
expressive dev --no-env         without copying .env into process.env
expressive dev build            dist/client (static app) and dist/server/index.js (node service, or fetch handler)
expressive dev build --pretty   unminified client, stable filenames
expressive dev build --no-html  without prerendered pages
expressive dev build --no-env   the same, for the build and the built server
expressive dev openapi [file]   an OpenAPI document of the routes in api/, openapi.json by default
expressive env                  write env.d.ts and warn of unset keys (@expressive/env)
expressive help [command]       commands, or one command's inputs
node dist/server/index.js       run the built service (default entry: the variable PORT, else index.ts's port, else 3000; a server.ts: whatever it starts)
```

Nothing is written into the project. The shell, the client entry and the generated router module
are virtual, addressed under `/.expressive/`. The router module regenerates when files appear or
vanish under `app/`, or an edit changes what it generates.

`@expressive/web/vite` exports `expressive()`, the host's plugins for a hand-written Vite config, hot
reload included. The CLI adds them and `@expressive/inspect/vite`.
It also exports `runBuild`, which builds as `expressive dev build` does. Under `expressive dev` the
command's own host replaces one from the Vite config.
`config` comes from the root. Server-only API - `compose`, `Current` - is `@expressive/web/server`;
the routes' OpenAPI document, for one of them to serve, is `@expressive/web/openapi`
([guide](https://github.com/gabeklein/expressive/tree/main/packages/dev#openapi)); the built app is `@expressive/web/fetch` or `@expressive/web/node`. The build generates them over
`compose`, passing its `api` and `pages` - entry plumbing, not arguments to pass by hand.

### The document

The root route's `Frame` can return the whole document, in place of an `index.html`:

```tsx
// app/index.tsx
import { Component } from "@expressive/mvc";
import { Route } from "@expressive/web";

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

Every page opens in it, prerendered or not: dev and the build render the `Frame` in Node down to
`<body>`, running no page. Its attributes and head tags then stay live in the browser. An app of one
page can return it from that page's function instead. Charset, viewport, `#root` and the entry script
are added for you.

What the `Frame` makes from the path, such as a canonical link or JSON-LD, is on each prerendered
page and left out of `200.html`. An inline `<script>` or `<style>` in the `<head>`, and a `<base>`,
stay as the page was served.

A relative `src` on a script names a file to build - see [Scripts](#scripts). Other files the head
names belong in `public/`.

If the `Frame` throws in Node, calls the server or takes over 5 seconds, a warning says why and
pages open in the default document until scripts load. A build fails for a missing script, or for an
`<html>` that surrounds only some pages.

### Scripts

Some code has to run before the page shows: picking a stored theme, starting analytics. Write it as
a file beside the root route, and name that file in the document's `<head>`:

```tsx
<script src="./theme.ts" />
```

```ts
// app/theme.ts
import { THEME_KEY } from "./keys";

const theme = localStorage.getItem(THEME_KEY);

if (theme) document.documentElement.dataset.theme = theme;
```

The build bundles the file with its imports, apart from the app, and writes it to `assets/` under a
hashed name. In dev, an edit to it or to anything it imports reloads the page.

- As written, it is a classic script: it runs before the first paint and holds the page back until
  it has, so keep it small. With `type="module"` it runs once the page is parsed.
- It runs once per page load, never on a render.
- It can import other scripts and JSON. Styles, `import.meta.url`, `api/` files and `_` modules fail
  the build.
- An attribute it sets on `<html>` stays, unless the `Frame` writes the same one. Classes from both
  are kept.
- A `src` starting with `/` or a URL is left as written, for files in `public/` and other sites. A
  relative one that names no file fails the build.

Only scripts in the document's `<head>` are built this way. Code a page needs is an `import`.

### Images

Name an image by its path from the file you are in, and the build prepares it for the page:

```tsx
// app/(about).tsx, beside app/harbor.jpg
export default () => <img src="./harbor.jpg" alt="The harbor at dawn" />;
```

Markdown's `![The harbor at dawn](./harbor.jpg)` works the same in `.mdx` pages. Install `sharp` for
the smaller copies and previews:

```bash
npm install --save-dev sharp
```

The page then gets:

- WebP copies 480, 800, 1200, 1800 and 2700 pixels wide, up to the image's own width. The browser
  downloads the one that fits the space and the screen.
- A blurred preview of a few hundred bytes inside the HTML, which shows until the image loads and
  needs no JavaScript.
- `width` and `height`, so the page doesn't move as images arrive.
- Lazy loading: an image off screen waits until it is scrolled near.

It is the same for prerendered pages and those rendered in the browser. Dev shows the original file
at its real size.

**The first image on a page** should load at once. Write `loading="eager"` on it.

**Anything you write wins.** `width={400}` sets the size and derives the height. `sizes="50vw"` helps
the browser pick a copy when CSS sets the width of an eager image; a lazy one is measured in browsers
that support it. Your own `srcSet` replaces the generated one, and `style` adds to the preview's
background.

**To leave an image alone**, put it in `public/` and write `src="/harbor.jpg"`. URLs and expressions
such as `src={photo.url}` are never touched. To choose between local files while running, import them,
which gives plain URLs:

```tsx
import day from "./day.jpg";
import night from "./night.jpg";

export default ({ dark }: { dark?: boolean }) => <img src={dark ? night : day} alt="" />;
```

Good to know:

- SVGs, GIFs and animated images keep their file, and get a size alone. So does every image where
  `sharp` isn't installed.
- See-through images and very small ones get no preview.
- CSS that sets only a width keeps the image's shape. CSS that sets only a height needs `width: auto`.
- With `object-fit: contain`, the preview shows in the space around the image. Turn it off with
  `style={{ background: "none" }}`.
- Location and camera data are dropped from the WebP copies, but stay in an original that is
  published as is.
- A `<source>` in a `<picture>` is left as written, and so is an image in a package or in server code.
- A relative path that names no file fails the build, as does one to an image in `api/` or under a
  `_` name.
- Copies are kept in `node_modules/.vite/expressive-images`, so only new or changed images are made
  again.

### Prerendering

`expressive dev build` renders each page in Node with `renderToString` from
`@expressive/dom/server` after the build, and writes it to `dist/client/<path>/index.html`: the
markup goes in `#root`, its hoisted `<title>`, `<meta>` and `<link>` go ahead of the shell's own
`<title>`, and the style rules it used go in a `<style>`. `index.html`'s own `<title>`, `<meta>`
and canonical link are the defaults: a tag the page renders for the same thing replaces it, in the
file and in the browser, until the page leaves. The client hydrates a page prerendered
for its own path, adopting the markup in place, and renders anything else fresh. Before hydrating
it loads the route modules that page's render used.

`--no-html` (or `runBuild(root, { html: false })`) leaves every page to the browser. If
prerendering fails as a whole - a shell without an empty `<div id="root">`, a bundle that will not
load, a `static paths()` that throws - the build warns and keeps the client-only output.

The build runs each page's module. If one starts a timer as it loads, `expressive dev build` waits
five seconds after it finishes, says so on stderr and exits.

Only pages that need nothing at request time are rendered. A route below a required or rest param
is skipped unless its Route class has `static paths()`, returning the absolute paths to render:

```tsx
// app/(blog)/[slug].tsx
import { Route } from "@expressive/web";

const posts = import.meta.glob("../../posts/*.md");

export default class Post extends Route {
  slug = "";

  static paths() {
    return Object.keys(posts).map(file => `/blog/${file.split("/").pop()!.slice(0, -3)}`);
  }
}
```

`static paths()` is bundled with the client code, so it has no Node APIs - list from static imports,
`import.meta.glob` or an absolute-URL `fetch`. A listed path no route matches warns and is skipped.

A page that needs the server while it renders stays client-rendered, and the build never runs
server code. In the build, `api/` call stubs stop at the server: a call aborts that page's render
and leaves that page to the browser, counted in the build's summary.

- A call from `new()` or a required field counts; one from an event handler or effect never runs.
- A Route whose data or `Frame` calls the server leaves every page below it to the browser.
- A `static paths()` that calls the server lists nothing.

A page that throws `Redirect` or `NotFound` stays client-rendered and is counted once in the build
summary. Rendering nothing, another throw or taking over 30 seconds warns per page. Effects never
run at build, so DOM listeners and browser-only reads belong in effects; `typeof window` tells the
build apart. A module that reads `window` or `document` at load fails the step, leaving every page
to the browser.

The empty shell is kept as `dist/client/200.html`. The built service serves `<path>/index.html`,
then falls back to the shell, and a static host should fall back to `200.html` too. A host that
falls back to the root `index.html` (Cloudflare Pages without a `404.html`) serves the prerendered
home page there. The client notices the page was rendered for another path and renders the right
one, but the home page shows until scripts load.

## Example

`example/` is a routed app, typechecked with the package. Running it needs a build: after
`bun run build` at the repo root, `bun run example`, `bun run example:build` or
`bun run example:start` here.

`bun run example:e2e` here runs its Playwright specs (`example/e2e/`) against both the dev server
and the built service, after `bun run build` at the root. Set `CHROME` to use a local Chromium
binary.
