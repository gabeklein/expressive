# @expressive/dev

`expressive dev` and `expressive dev build` for an Expressive app: Vite underneath, `@expressive/dom`
as the renderer, `@expressive/router` for the tree that `app/` generates, and `@expressive/inspect`
on the dev server.

## Project layout

```
app/                  file-based routes - frontend only; server code lives in api/
  index.tsx           /            exports: Page, Layout, Loading, Catch, label, Router, default
  about.tsx           /about       leaf
  blog/index.tsx      /blog        folder = scope; its index is the "/blog" page
  post.tsx            /post/:slug  export const Params = { slug: "" } - see Params
  room/index.tsx      /room/:id    export const Params = { id: "" } - the folder moves below it
  convoy/index.tsx    /convoy      the list
  convoy.tsx          /convoy/:id  export const Params = { id: "" } - the detail, under convoy/index
  docs.tsx            /docs/*      export const Params = { path: [] as string[] } - a rest param
  format.ts           -            exports no route role, so a support module
  _ui/                -            private: never a route, nor anything below it
app.tsx | src/app.tsx single root component instead of app/ (default export)
api/                  optional HTTP routes under /api: verbs, calls, catch-alls, folder gates (api/ routes, below)
  hello.ts            /api/hello   names as in app/
  photo.ts            /api/photo/:id
  _store.ts           helper       private, as in app/
index.ts              optional server settings: export default config({ port, handle, target })
server.ts             optional server entry over the built app from @expressive/dev/fetch or /node (Server entry, below)
index.dev.ts          optional, dev only: index.ts's settings plus env(), the bindings a host would pass
index.html            optional custom shell (#root and the entry script are injected if missing)
vite.config.ts        optional, merged under the host's config
```

A plain name is a route; `_` makes a file or folder private, along with everything below it, and
`*.test.*`, `*.spec.*` and `.d.ts` files are never routes. In `app/`, a file is a route when it
exports `default`, `Page`, `Layout`, `Loading` or `Catch` - any other module is support code;
`Params` without one of them fails the build, and a module re-exporting with `export *` is not a
route (it warns) - list its route exports by name. A file beside a folder whose `index` is a route
(`blog.tsx` and `blog/index.tsx`) fails the build - both serve `/blog` - unless the file's
`Params` has a required key, which puts it below the folder (see Params).

**Migrating from parenthesised and bracketed names.** Old names - `(about).tsx`, `[id].tsx`, `[...].tsx` - fail
the build in one message naming what each became, followed by the plain files in that folder that
route once they're gone. Rename the old names; prefix `_` on any listed file that shouldn't route.
Leaving a listed file's name as it is keeps it as a route. `Page` may be a function,
reading its params through `Route.get().match`, or `class Page extends Route` (from
`@expressive/dev`) with `this.match`, its own fields and `render()`. That is the one intended use of `Route` - folders
express nesting. dev's `Route` owns no suspense boundary unless given a `fallback` or `Catch`, so a
page's waits show its slot's `Loading`.

Route content nests `default` → `Layout` → `Page`; each is optional, and a missing one passes its content through.

| Export | Use it for |
| --- | --- |
| `default` | Route state as a Model or Component; in a leaf, a Component is the page itself. |
| `Layout` | A frame around the page. |
| `Page` | A folder's index page, or a leaf whose state and view are separate. |
| `Catch` | The folder's error and not-found screen. |

A class `default` is built during the navigation hold. Its `new()` may await and throw `Redirect` or `NotFound` before anything below renders. Its effects start in the browser only - never during server render or prerender. The folder's `Layout`, pages and `Catch` render in the route's context, where `X.get()` finds it and the Models it constructs in its fields - not an instance it merely holds (`feed = shared`, `cart = Cart.new()`). Its `render()` is unused except in a leaf, where a Component default is the page, inside `Layout`. It is destroyed after navigation settles away from the route, then rebuilt on re-entry or a param change. `new()` runs once per instance: a sign-out guard there does not re-run; read the session while rendering when the page must react. A function default renders as a wrapper, or as a leaf page. It must return an element; wrap text in a fragment. A leaf Model default without `Page` renders nothing and warns. A function index default that never reads its `children` prop warns at build and on save in dev when its module has a `Page` or `Layout` or its folder has routes below, since those would never show.

A route can guard itself. Wrap a call in `set(() => call())`: a stub's `length` matches its
source, and `set` calls a zero-length function with the field's name - so a call whose first
parameter is defaulted or rest would get `"profile"`:

```tsx
// app/me/index.tsx
import { Redirect } from "@expressive/dev";
import { Component, get, set } from "@expressive/mvc";
import { Session } from "../session";
import * as account from "../../api/account";

export default class Me extends Component {
  session = get(Session);
  profile = set(() => account.profile());

  protected new() {
    if (!this.session.me) throw new Redirect("/signin");
  }
}

export function Page() {
  const { profile } = Me.get();
  return <h1>Hi, {profile.name}</h1>;
}
```

In a page, throw `new NotFound()` for a missing record or `new Redirect("/login")` to navigate:

```tsx
import { NotFound, Redirect } from "@expressive/dev";

export function Page() {
  if (!record) throw new NotFound();
  if (!session) throw new Redirect("/login");
  return <article>{record.title}</article>;
}

export function Catch({ error, retry }) {
  return error instanceof NotFound ? <p>Record not found</p> : <button onClick={retry}>Try again</button>;
}
```

`Catch` replaces the folder's `Layout` while showing an error. A folder `Catch` claims every unmatched path below it. A redirect followed immediately by another shows `Catch`: an `a → b → c` chain stops at `b`.

- Throwing `Redirect` or `NotFound` works while a route decides what to show - in render, or in
  the `new()` of a Model under a matched route, async included. From an event handler or an
  effect, navigate with `Route.get().goto(path)` instead.
- A `Redirect` to another origin, or to a path no route serves, loads that page in full
  (`window.location.assign`).
- A page that throws `NotFound` was still served with 200 - its URL matched a route. Only a URL no
  route matches gets the server's 404.
- A `Catch` showing its own route's refused `default` renders outside the route's context, so
  `X.get()` there does not find that default.
- Hot reload keeps a class `default` and its state through edits to render, `Page` or its
  methods. An edit to its fields, its `new()` or its `Params`, or a changed `default` export,
  rebuilds it. A hot update retries a `Catch` on screen.

Generation fails on a `NotFound` route export (removed - test `error instanceof NotFound` in
`Catch`) and on a function `default` taking `route` (0.6's entry hook - throw `Redirect` from a
class `default`'s `new()`). A class `default` that is neither a Model nor a Component throws, naming
its route, when the route loads.

`Loading` is the placeholder for the content slot of the `Layout` beside it: any page rendered
there that cannot show anything yet - its code, its default guard or its data still pending - shows
it in place, inside the layout. It reaches pages at any depth until a nested `Layout`, which starts
its own slot. A page's own `Loading` covers that page first. Navigation inside the app never shows
it - the current page holds until the next is ready (`Router.get().navigating` meanwhile); it is
for arriving cold, by link or refresh. A Component or a Model with its own `fallback` keeps its
waits to itself.

`label` names the route for breadcrumbs (`Route.get().parent.label`). It must be a `const` string
literal (`export const label = "Blog"`) - the generated tree inlines it, so a lazy module's label is
on hand before its chunk loads; anything else fails generation. A leaf labels itself, a folder's
`index.tsx` its folder: the parent of its page, or, with no other routes inside, the one route it
collapses to - its page's own `Route.get().label`.

Other file types route through a Vite plugin that declares them in its `api`:

```ts
api: { expressive: { routes: { extensions: [".mdx"], compile: (source, path) => ({ code, label, meta }) } } }
```

`compile` returns the module as JavaScript, for reading its exports, or that plus the `label` and
`meta` its route gets - an `export const label` in the file wins; `meta.order` sorts siblings. Such
a file is a route by its plain name and its `default` export is the page. Its `index` is the
folder's page, beside an `index.tsx` that keeps the folder's `Layout`; a path served twice fails
generation. A project with no Vite config gets `@expressive/mdx`'s plugin added when it is
installed; with one, add `mdx()` from `@expressive/mdx/vite` to it.

The root `index.tsx` may export `Router`, a subclass of dev's `Router`, mounted in its place - to
override `navigate()` for View Transitions, or add methods. Subclass dev's, not router's
`BrowserRouter`: both `Router.get()` and the subclass's `get()` then find it, and prerendering
records where it lands. Prerendering constructs it and runs `new()` without `window` - guard what
touches it there.

Each route module becomes its own chunk, loaded when the route is first entered - `default`
included - unless it is the root or exports `Loading` or `Catch`, which must be on hand before
anything below them can wait or fail.

JSX compiles against `@expressive/dev`'s runtime, which is `@expressive/dom`'s. Set
`"jsxImportSource": "@expressive/dev"` in the app's tsconfig; the types carry dom's `Model`
augmentation (`Model.get()` and friends), so nothing else is needed.

The tsconfig's `include` must list `api/`, `index.ts` and `index.dev.ts` beside `app/` - nothing
imports them, so `tsc` checks them only through `include`. Add any folder they import from too:

```json
{ "include": ["app", "api", "index.ts", "index.dev.ts", "env.d.ts"] }
```

## Params

A route declares its URL params as an exported object literal. `Params` is navigation info, not
state - it says where the user is now. A Model digests it while it's built; since the level's
`default` is built once per visit, and a param change is a new visit, what it digests stays right.

```tsx
// app/room/index.tsx - serves /room and /room/:id
import { Model } from "@expressive/mvc";
import { enter } from "../../api/room";

/** URL params for everything in room/. */
export const Params = {
  /** The room's id - "new" at the bare /room. */
  id: "new"
};

export default class Room extends Model {
  name = "";

  protected async new() {
    const { id } = Params;
    this.name = await enter(id);
  }
}
```

```tsx
// app/room/notes.tsx - /room/:id/notes
import { Params } from ".";

export const Page = () => <h1>Notes for room {Params.id}</h1>;
```

Each key is a segment, in order, and each value sets its type and default:

```ts
export const Params = { id: "" };                 // required: /room/7 → "7"; /room is a 404
export const Params = { id: "new" };              // /room/7 → "7"; /room → "new"
export const Params = { page: 1 };                // /list → 1; /list/3 → 3; /list/x is a 404
export const Params = { year: "", month: "01" };  // /blog/2024 → month "01"
export const Params = { path: [] as string[] };   // rest: /docs → []; /docs/a/b → ["a", "b"]
```

- `""` or `0` means the URL must supply the segment. Any other value is what the bare path gets.
  Only trailing params take defaults, and a rest param comes last.
- On a leaf, params follow its name: `blog.tsx` with `{ slug: "" }` serves `/blog/:slug`. On a
  folder's `index`, the whole folder moves below them, and serves no children without them - with
  `{ id: "new" }`, `/room/notes` is room "notes".
- Beside a folder of its name, a leaf with params serves inside it: `convoy.tsx` with `{ id: "" }`
  serves `/convoy/:id` under `convoy/index.tsx`'s `default`, `Layout` and `Catch`, while the index's
  `Page` is the list at `/convoy`. Every `/convoy/*` URL passes through `convoy/index`. A detail with
  routes of its own (`/convoy/:id/log`) needs the param on the index instead. A folder index that
  declares `Params` too fails the build, and so does a leaf with no required key beside an index
  page - both serve `/convoy`.
- A static name wins over a param at its level: with `convoy/maker/index.tsx` declaring
  `{ id: "" }`, `/convoy/maker/3` is the maker, and `/convoy/maker` is a 404 in `convoy/index`'s
  `Catch`, never convoy "maker". So a param can't take a static sibling's name.
- A rest param on an `index`, the root's included, gets what the routes below leave:

  ```tsx
  // app/index.tsx
  export const Params = { path: [] as string[] };
  export const Page = () => Params.path.length ? <Legacy /> : <Home />;
  ```

  `/` renders `Home`, a path no route fits renders `Legacy` - a 200, with no `Catch` needed. A
  path that fits a param route but fails it - a non-number, a static sibling's name - still 404s. A
  folder with a `Catch` keeps its unmatched paths, unless a param sits on or above it - those
  reach the rest page. The rest stands alone, the index
  exports `Page`, and only the `Page` reads it - not the index's `default` or `Layout`. Named
  params on the root `index` fail the build: it has no segment of its own.
- A default doesn't redirect: `/room` and `/room/new` render the same thing, as separate visits, so
  moving between them remounts the level - its `default` rebuilt, its `Layout` rendered afresh. A
  relative link on the bare path fills the default - `<Link to="notes">` on `/room` goes to
  `/room/new/notes` - and so does `Route.get().goto({ id })` on the route declaring them.
- A number that doesn't convert, or a missing required segment, doesn't match: the parent folder's
  `Catch` shows the 404, and nothing at the route's level loads.
- Prerendering renders a defaulted bare path like a static page; a required or rest param needs
  `paths()`.

Read `Params` by importing it - `from "."` in the folder, `from ".."` a level up, aliased to read
several (`import { Params as Org } from ".."`). It's typed from the literal, and JSDoc on a key
shows on hover. The import loads only the params, never the index's Model or calls.

- A read during a render under the route resolves and subscribes, so a param change re-renders.
- While dev builds the level's `default` - its field initialisers and `new()` up to the first
  `await` - a read resolves too, including from Models it builds or owns then. Other Models take the
  value from the default (`Room.get()`) or read it in render.
- Anywhere else it throws: after an `await`, in an event handler or detached callback, in a class
  `Page` or `Layout`'s field initialisers, or from outside the route. Copy it where it resolves:
  `const { id } = Params` in render or in the default.
- A screen held through a navigation reads the params it last matched, and a render under a
  `default` reads the params that default was built with. A `Catch` reads its level's
  params when the error came from inside it.

An `api/` verb module declares `Params` the same way; its verbs read them in the request, across
`await`. A call module can't - calls live on static paths, and take an id as an argument.

## Start here

One small app, grown a step at a time. Each step links to its reference section below.

**1. A page.** A file in `app/` is a route. `expressive dev` serves it, and a deep link or a
refresh on `/about` loads the right page - [Project layout](#project-layout).

```tsx
// app/about.tsx
export function Page() {
  return <h1>About</h1>;
}
```

**2. A server function.** An async function exported from a module in `api/` runs on the server.
The page imports it like any module and gets a typed call - no fetch code - [Calls](#calls).

```ts
// api/tally.ts
let total = 0;
export async function add(by: number) { return (total += by); }
```

```tsx
// app/tally/index.tsx
import { Component } from "@expressive/mvc";
import { add } from "../../api/tally";

export class Page extends Component {
  total = 0;

  async bump() {
    this.total = await add(1);
  }

  render() {
    const { total, bump } = this;
    return <button onClick={() => bump()}>Total: {total}</button>;
  }
}
```

**3. HTTP routes.** A file in `api/` answers under `/api`, named as in `app/`: `hello.ts` serves
`/api/hello`, and a `_` name like `_store.ts` is a helper. Export a verb; a returned object is JSON.
URL params are a `Params` export - [api/ routes](#api-routes).

```ts
// api/hello.ts - GET /api/hello
export const GET = () => ({ hello: "world" });

// api/photo.ts - GET /api/photo/7
export const Params = { id: "" };
export const GET = () => ({ photo: Params.id });
```

**4. Gates.** A folder's `index.ts` may default-export a gate. It runs before every route and call
in the folder - throw to refuse.

```ts
// api/admin/index.ts
import { Current } from "@expressive/dev/server";
import { Forbidden } from "@expressive/dev/server";

export default () => {
  if (Current.get().cookies.admin !== "root") throw new Forbidden("Admins only.");
};
```

A page guards itself through its route `default`: `new()` awaits a call, which meets the gates
first, so a refusal stops the page before it renders - [Guarding a page](#guarding-a-page). A guest
here lands on `/login` (`server/db.ts` stands for the app's data layer):

```ts
// api/account/index.ts
import { Current, Redirect } from "@expressive/dev/server";

export default () => {
  if (!Current.get().cookies.session) throw new Redirect("/login");
};

// api/account/me.ts
import { Current } from "@expressive/dev/server";
import { db } from "../../server/db";

export async function me() {
  return db.user(Current.get().cookies.session!);
}
```

```tsx
// app/account/index.tsx
import { Model } from "@expressive/mvc";
import { me } from "../../api/account/me";
import type { User } from "../../server/db";

export default class Account extends Model {
  user?: User = undefined;

  protected async new() {
    this.user = await me();
  }
}

export function Page() {
  const { user } = Account.get();
  return <h1>Hi, {user?.name}</h1>;
}
```

**5. Middleware.** `index.ts` configures the server. `handle` runs around every request - calls,
`api/` routes, pages and files - [handle](#handle).

```ts
// index.ts
import { config } from "@expressive/dev";

export default config({
  handle: ({ request, next }) => {
    console.log(request.method, request.url);
    return next();
  },
});
```

To run the app inside something - a database session, a transaction - return `next()` from within
it: `handle: ({ next }) => db.session(() => next())`.

**6. Deploying to Workers.** `target: "fetch"` builds a fetch handler instead of a Node server. Pages
and files come from the `ASSETS` binding in `wrangler.jsonc`. Declare bindings on `Env` to type
`env` - [Deploying to a fetch host](#deploying-to-a-fetch-host).

```ts
// index.ts
import { config } from "@expressive/dev";
import { db } from "./db";
import { d1 } from "./d1";

declare module "@expressive/dev" { interface Env { DB: D1Database } }

export default config({
  target: "fetch",
  handle: ({ env, next }) => db.session(() => next(), d1(env.DB)),
});
```

In dev there is no Worker, so `index.dev.ts` supplies the bindings from wrangler's local platform.
`expressive dev` reads it in place of `index.ts`; the build never does - [env and index.dev.ts](#env-and-indexdevts).

```ts
// index.dev.ts
import type { Env } from "@expressive/dev";
import { getPlatformProxy } from "wrangler";
import settings from "./index";

settings.env = async () => (await getPlatformProxy<Env>()).env;

export default settings;
```

## Server

`index.ts` runs on the server - in dev on Vite's module runner, in production inside
`dist/server/index.js`, which serves `dist/client` (with `public/`, copied only there) and the shell
for client routes, as [handle](#handle) details. Its default export is `config({ ... })` from `@expressive/dev`,
an identity function that types the settings: `target`, `port` and `handle`. Any other key fails
the dev server and the build by name.

### Server entry

Without a `server.ts`, the build writes a default `dist/server/index.js`: on Node, a server on
`port` serving the app; on the fetch target, a module exporting the app and `index.ts`'s named
exports.

A root `server.ts` beside `index.ts` replaces it - the build bundles it as `dist/server/index.js`,
keeping its exports. It imports the app - `handle`, `api/` calls and routes, pages and the shell,
what the default entry serves - in one of two shapes:

- `@expressive/dev/fetch`: `{ fetch(request, env?, ctx?) }`. The name is the interface, not the
  deploy target - Bun on the node target imports it too. Pages and files come from `env.ASSETS` on
  the fetch target, from `dist/client` on Node.
- `@expressive/dev/node`: a Node request listener, `(req, res)`, over `dist/client`. Node target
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
import handler from "@expressive/dev/node";

createServer(handler).listen(8080);
```

Bun serves a default export with `fetch` - `bun dist/server/index.js`, on Bun's port (`PORT`, else
3000), not `settings.port`. Bun passes its `Server` as `env`, which the app ignores:

```ts
// server.ts
import app from "@expressive/dev/fetch";

export default app;
```

Workers spread the app beside platform handlers - see Deploying to a fetch host.

### handle

`handle({ request, env, ctx, next })` is fetch middleware around every request the host forwards:
`api/` calls and routes, pages and static files. Return a `Response` to answer, or nothing to pass. `next()`
runs the app below and resolves its reply - to return, rewrite or wrap:

```ts
// index.ts
import { config } from "@expressive/dev";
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
  To read the body and still pass it on, read `request.clone()`.
- `next()` resolves a `Response` with mutable headers (a 101 upgrade as is); a throw below resolves
  its error reply rather than rejecting. A reply `handle` discards has its body cancelled.
- `handle` runs outside the request's scope: `Current`, `Cookies` and `get(Model)` throw there, and
  work inside `next()` - `db.session(() => next())` encloses all of it. Cookies go out on the `Response` it
  returns; work after the reply goes through `ctx.waitUntil`.
- A thrown `HttpError` answers its status - on a call as the call's error, else JSON `{ message }`
  (`Redirect` sets `Location`). Anything else is logged and answered with a 500 whose message shows
  in dev only.
- Below `handle`: an `api/` call or route under `/api` (below), else the page or file - on Node, the file or `<path>/index.html` from
  `dist/client`; on the `fetch` target, from `assets` (`env.ASSETS` by default); in dev, the file
  or `<path>/index.html` from `public/`. Else the shell (`200.html`, else `index.html`) for a GET or HEAD outside `build.assetsDir`:
  with 200 on a path a page route matches, with 404 for a navigation (`accept` has `text/html`) no
  route matches, so the nearest `Catch` handles `NotFound`. Anything else is a bare 404, so a stale chunk
  never comes back as HTML; a built app answers other methods than GET and HEAD with 404 too. A
  single-file app (`app.tsx`) gets the shell with 200 for every navigation. The page routes are
  the `app/` files exporting `Page` or a leaf `default` - a deep link into a route the scan can't see (a custom root
  `Router`, a `<Route>` in a `Layout`) gets the shell with 404; a page with a rest `Params` claims
  those paths for a navigation - another request there (`/robots.txt` under a root rest) gets the
  bare 404.
- With a non-root Vite `base`, all of `api/` serves under `<base>api`; pages don't route under one
  yet.
- In dev, Vite's own requests skip it: paths outside `base`, `/@vite/*`, `/@id/*`, `/@fs/*`,
  `/node_modules/*`, `/.expressive/*` other than calls, `/__inspect`, `/__open-in-editor`,
  `server.proxy`'s prefixes, the bare `?import`, `?url` and `?raw` flags, and source files under
  the root outside `public/`. Calls and `/api` paths never skip it. A request it passes that is neither a file nor a navigation goes on to
  Vite's middlewares, with the headers `handle` added and the request it forwarded.
- A navigation never reaches a later middleware - dev answers it with the shell first. A Vite plugin
  in `vite.config.ts` that serves pages from its own `configureServer` middleware needs
  `enforce: "pre"` to run ahead of dev's.

`env` is the request's bindings - see env and index.dev.ts, below.

`compose(settings)` from `@expressive/dev/server` builds the app without a server, for tests of
`handle` - pages come from a stubbed `assets`, and options `env` and `ctx` stand in for the host's:

```ts
import { compose } from "@expressive/dev/server";
import settings from "../index.ts";

const app = compose(settings);
const page = await app(new Request("http://x/invite/abc"), { assets: { fetch: async () => new Response(shell) } });
```

It composes no `api/` routes. Test a route's logic by moving it into a function of
plain arguments - a helper beside the route - which the route calls with what it reads:

```ts
// api/_store.ts
export const photo = (id: string) => db.photos.find(id);

// api/photo.ts
import { photo } from "./_store";
export const Params = { id: "" };
export const GET = () => photo(Params.id);

// api/_store.test.ts
expect(await photo("7")).toMatchObject({ id: "7" });
```

### api/ routes

A root `api/` folder beside `app/` holds HTTP routes, served under `/api`. A module's location is
its path, named as in `app/`:

```
api/index.ts          /api
api/logout.ts         /api/logout
api/photo.ts          /api/photo/:id, with export const Params = { id: "" }
api/_store.ts         a helper - private, never a route
api/auth.ts           /api/auth and everything below it, with a default
```

A `_` name is private, at and below: a helper that may export anything, never a route, and never
importable by the client. `*.test.*`, `*.spec.*` and `.d.ts` files are skipped. Every other `.ts`,
`.tsx`, `.js` or `.jsx` file is a route. Routes take no parameters - they read the request from
`Current`, and URL params through `Params` (see Params):

```ts
// api/photo.ts
import { photo } from "./_store";

export const Params = { id: "" };
export const GET = () => photo(Params.id);

// api/hook.ts
export async function POST() {
  const { json, send } = Current.get();
  const event = await json();

  await send(200);
  await record(event); // after-work: runs once the reply has left
}
```

- `GET`, `POST`, `PUT`, `PATCH`, `DELETE` and `OPTIONS` answer that method on the module's own path.
  A returned value is the reply: a `Response` as is, a plain object or array as JSON, a string as
  text, nothing as 204. HEAD runs `GET` and drops the body. Another method gets 405 with `Allow`.
  Nothing answers OPTIONS for you - CORS and preflight go in `handle` or a folder gate.
- HEAD runs `GET` in full, side effects included, and browsers and crawlers prefetch GETs - so
  keep anything that changes state off `GET`. A logout is `POST` in `api/logout.ts`, not `GET`.
- A route or gate that throws anything but an `HttpError` answers a logged 500 - its message shows
  in dev only, as with `handle`.
- A `default` export answers every method on its path, and below it wherever no deeper route
  matches - the rest in `Current.get().params["*"]`. It is a catch-all, and the place to mount a
  fetch handler. Routes take no arguments, so the default is an arrow that returns the handler,
  which is then called with `(request, env, ctx)`:

  ```ts
  // server/legacy.ts
  export const legacy = new Hono().basePath("/api/legacy").get("/users/:id", c => c.json({ id: c.req.param("id") }));

  // api/legacy.ts - /api/legacy and /api/legacy/*
  export default () => legacy.fetch;
  ```

  The path is not rewritten: the handler sees `/api/legacy/users/1`, so the mounted app needs its
  base path. A `fetch` that needs `this` goes bound: `() => app.fetch.bind(app)`.
- In a folder's `index.ts`, `default` is instead the folder's gate. It runs before every route in the
  folder and below, outermost first - for paths no route matches too, so a refused caller gets the
  same answer either way. Finish to pass; throw to refuse (an `HttpError` answers its status as JSON
  `{ message }`, anything else a logged 500); return a `Response` or a fetch handler to answer;
  `Current.get().next()` runs everything below and resolves its reply, to wrap it. Models the gate
  activates are found by `X.get()` below it until the request ends, and a failing async `new()`
  refuses:

  ```ts
  // api/account/index.ts
  export default () => {
    Session.new(); // its async new() reads the cookie and throws Unauthorized to refuse
  };

  // api/account/me.ts
  export const GET = () => Session.get().user;
  ```

  A gate sees its own folder's params; a route sees the full match's.
- A path no route serves, or a folder `index.ts` with only a gate, is a JSON 404 - never the shell.
- Matching is exact and case-sensitive, on decoded segments - `/api/caf%C3%A9` reaches `api/café.ts`.
  A fixed name beats a param, which beats a rest param or a `default`, and a segment never
  backtracks: once `api/admin/` matches `admin`, `/api/admin/users` is a 404 if `admin/` lacks
  `users`. A malformed `%` escape is a 400. An empty segment (`//`, a trailing `/`) never matches,
  except inside a rest - its first segment must be non-empty.
- A list and its detail share a level as in `app/`: `api/convoy/index.ts` serves `/api/convoy`,
  `api/convoy.ts` with `Params = { id: "" }` serves `/api/convoy/:id` under the folder's gate, and
  `api/convoy/maker.ts` takes `/api/convoy/maker/…` - never convoy "maker".
- Params arrive decoded, slashes included (`%2F` is `/`) - never join one onto a file path.

#### Calls

A module in `api/` serves verbs or calls, never both. A verb module exports verbs or a `default`; a
call module exports async functions, each a call. Either may export `Error` subclasses and types.
The app imports a call, gets a typed stub, and the function runs on the server:

```ts
// api/account/index.ts - verbs, and the gate for account/ and the call file beside it
export default () => void Session.new();
export const GET = () => Session.get().user; // REST: GET /api/account

// api/account.ts - calls
export class Taken extends Error {
  status = 409;
}

export async function rename(name: string) {
  if (await db.user.exists(name)) throw new Taken(`${name} is taken.`);
  return db.user.rename(name);
}

// app/me/index.tsx
import { rename, Taken } from "../../api/account";
```

- A call is a `POST` to its module's path plus its name - `rename` in `api/account.ts` posts to
  `/api/account/rename` - with `content-type: application/json` and a JSON object of arguments
  by parameter name (`{ "name": "bob" }`). One destructured parameter is the body itself; a rest
  parameter is one key holding an array; no parameters, no body. An array by position is accepted
  too - provisional, for clients with no build. The reply is the value as JSON, 204 for
  `undefined`, or an error as `application/problem+json` with `type` naming its class.
- A call URL is answered by the call, refusals included - never by a verb. A call refuses a method
  other than `POST` (405), a content-type other than `application/json` (415) and
  `Sec-Fetch-Site: cross-site` (403); verbs other than `GET`, `HEAD` and `OPTIONS` refuse a
  cross-site request too. Parameter names are part of the wire - renaming one changes the request.
- A call file beside a folder of the same name belongs to the folder: the folder's gates run before
  its calls, and the folder's `index.ts` serves the verbs at its path. A call named like a route in
  the folder (`rename` beside `api/account/rename.ts`) fails the build; dev logs it on save.
- An `index.ts` is never a call module - put its calls in the file beside its folder.
- Calls are always `POST`. Export `GET` to serve a GET - a call with no parameters can still mutate.
- The folder gates run before a call as before a verb: a refusal rejects the call with the gate's
  error, Models a gate activates are found by `X.get()` in the call, and `next` wraps it.
- An `Error` subclass a call module exports crosses with the calls: thrown on the server, it rejects
  on the client as the same class, its fields kept - one a gate throws too. One a verb module
  exports rejects as an `Error` with its message and fields, so declare an error the client must
  catch in the call file and import it into the gate. Other errors answer a 500, as with `handle`.
- A gate that answers a call with its own `Response` - anything but a 2xx JSON reply or a 204 -
  rejects the call with an `HttpError` carrying that status and the body's text.
- Only calls the client build imports are callable; an unimported export is no endpoint. In dev,
  every call of every call module is callable from the first request.
- A call reads the request from `Current` - cookies, headers, `env`.
- Calls sit on static paths: a call module below a folder with `Params` fails the build - take the
  id as an argument.
- The client may import a call module's calls, `Error` subclasses and types - and nothing from a
  verb module or a helper.

`Current` (from `@expressive/dev/server`) is the request in progress, readable from any server
Model or function in a call, a gate or a route: `Current.get().url`, `.cookies`, `.request` (a Web
`Request`), `.params`, `.env`, and `setHeader` for the reply. Cookies the app uses are better
declared as a `Cookies` subclass. Its accessors read the request live, so a reused instance may hold
it in a field (`current = get(Current)`) but should not copy its values into its own.

Gates and routes also read the body and decide the reply through it:

- `json(check?)` parses a JSON body (`undefined` when empty); invalid JSON, another content-type or a
  throwing `check` rejects with `BadRequest`. `text()` reads it as a string. Both cap the body at
  1 MB - over it, a 413 (`PayloadTooLarge`).
- `send(body?)` or `send(status, body?)` sends the reply and resolves once it has left; code after
  it is after-work, handed to `ctx.waitUntil`. A number is a status, a `Response` the whole reply, a
  plain value JSON, a string text, a stream streamed. `Current.send(...)` is the same.
- A second `send`, or `setHeader` after one, throws. A call answers with its return value -
  `send`, `json`, `text` and `next` throw there.
- `ctx` is the host's execution context.

#### Guarding a page

A route's `default` class guards its pages: `new()` awaits a call, and the call's folder gates run
first. The route builds the class before rendering anything below, holding the current screen
meanwhile.

```ts
// api/team/index.ts
import { Current, Forbidden } from "@expressive/dev/server";

export default () => {
  if (!Current.get().cookies.session) throw new Forbidden("Sign in first.");
};

// api/team/members.ts
import { db } from "../../server/db";

export async function members(team: string) {
  return db.members(team);
}
```

```tsx
// app/team.tsx
import { Model } from "@expressive/mvc";
import { members } from "../api/team/members";
import type { Member } from "../server/db";

export const Params = { id: "" };

export default class Team extends Model {
  members: Member[] = [];

  protected async new() {
    this.members = await members(Params.id);
  }
}

export function Page() {
  const { members } = Team.get();
  return <ul>{members.map(member => <li key={member.id}>{member.name}</li>)}</ul>;
}
```

- A refusal rejects the call, and `new()` with it: a `Redirect` (or a subclass) navigates; anything
  else - an error with a 3xx `status` and `location` included - reaches the nearest `Catch`, whose
  `retry` builds the class again.
- Calls sit on static paths, so a param page passes its params as arguments. A folder `default`
  reads its index's `Params` the same way, on the pages below the index as well.
- A guard is a data load, not a separate check: every call still runs its gates.
- A page whose `default` calls the server is not prerendered.

The dev server and the build fail on:

- a route with no verbs, no `default` and no calls (a folder `index.ts` with only a gate is fine), a
  `default` beside verbs outside an `index.ts`, or a class as a folder's `default` - a function that
  activates the Model covers it;
- any other runtime export from a route - a function that isn't async, a class that isn't an
  `Error`, a value or a re-export (type exports are fine) - `api/index.ts`'s are reserved. A
  route re-exporting with `export *` fails the build: list the verbs by name, `export { GET } from`;
- a parenthesised or bracketed name, naming what it became, and the plain files that route once
  they're gone (see the migration note under Project layout); a name starting
  with `:` or `*`; and two modules on one path (`api/dev.ts` and `api/dev.tsx`);
- a module exporting both verbs (or a `default`) and calls, an `index.ts` exporting calls, and a
  file beside its folder (`api/dev.ts` beside `api/dev/`) exporting verbs;
- a call named like a route in its folder, or an error class exported under one name by a call file
  and its folder's `index.ts` - the build fails; dev logs it on save;
- `app/api/`, `app/api.tsx` or `public/api/` beside `api/`, in any case - `/api` belongs to the
  folder. Without `api/`, the app may own `/api` itself;
- a call module below a folder with `Params`;
- a client module importing anything from a verb module or a helper, through an alias too.

In dev, routes load on the module runner per request, so an edit to a route or a helper it imports
lands on the next one; a file added, removed or renamed under `api/` is picked up as well. A save
under `api/` logs these errors, and a request to a broken route answers a 500 naming the file. A
helper that doesn't parse fails only the routes importing it. `api/` routes are never prerendered.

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
import { config } from "@expressive/dev";
import { db } from "./db";   // SQLiteConnection.new(types) - no source
import { d1 } from "./d1";   // the app's adapter from a D1 binding to sql's Engine

declare module "@expressive/dev" { interface Env { DB: D1Database } }

export default config({
  target: "fetch",
  handle: ({ env, next }) => db.session(() => next(), d1(env.DB)),
});
```

```ts
// server.ts
import type { Env } from "@expressive/dev";
import app from "@expressive/dev/fetch";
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
import type { Env } from "@expressive/dev";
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
import { env } from "@expressive/dev";

const db = connect(env.DATABASE_URL);
```

- `env` reads any key on the server; in the browser only `PUBLIC_` keys, read at build - any other
  throws. For another prefix, add `env({ prefix: "CLIENT" })` from `@expressive/env/vite` to
  `vite.config.ts`; it replaces the host's.
- The same files fill `process.env` in dev, during `dev build` and at the built server's boot, for
  dependencies that read it - keys already set and `NODE_ENV` are left alone. `--no-env` skips
  this; `env` reads the files either way. A script or tool outside these - or a `--no-env` app
  opting back in - calls `registerEnv()` from `@expressive/dev/server` first.
- The mode is `NODE_ENV`, for client and server alike: `development` in dev, `production` for a
  build and for a built server it is unset for. Files load from the working directory, so a
  `vite.config.ts` `root` elsewhere splits the two sides.
- Run `expressive env` to write `env.d.ts` (a `prepare` script fits); dev only refreshes it when
  `.env` changes. Its keys type `env` and `Env`.

## From 0.6

| 0.6 | 0.7 |
| --- | --- |
| `import { config } from "@expressive/dev/server"` | `from "@expressive/dev"` |
| `around: (next, { env }) => db.session(next, …)` | `handle: ({ env, next }) => db.session(() => next(), …)` |
| `fetch(request, env, ctx, next)` answering paths | an `api/` route, or `handle` returning a `Response` |
| `fetch` returning nothing to fall through | `handle` returning nothing |
| `scheduled` (and other members) | `server.ts`'s default export, beside `...app` - [Server entry](#server-entry) |
| `around` wrapping calls only (no `fetch`) | `handle` wraps pages and static files too |
| a throw in `fetch` reaching the host | an `HttpError`'s status, else a logged 500 |
| `Cookies.set` or `X.get()` inside `fetch` | `Set-Cookie` on `handle`'s `Response` |
| `export async function bindings()` | `settings.env = () => ({ ... })` in `index.dev.ts` |
| `bindings` on the fetch target only, in dev | `index.dev.ts` on either target |
| Node's `Current.get().env` as `{}` | `process.env` over `.env` |
| `declare module "@expressive/rpc" { interface Env }` | `declare module "@expressive/dev"` |
| `AppConfig` | `Settings` |
| `app/blog/remote.ts` exporting calls | `api/blog.ts` or `api/blog/name.ts` - a `remote.ts` or `remote/` left in `app/` with no route in it fails |
| a remote entry's default gate | `api/<folder>/index.ts`'s default |
| a call's params filled from the page URL | an argument - calls sit on static paths |
| `remote: { opaque: false }` | gone - a call posts to `/api/<module>/<name>` on every build |
| the gate check before a gated page | a route `default` whose `new()` awaits a call - [Guarding a page](#guarding-a-page) |
| `(about).tsx`, `(group)/` | `about.tsx`, `group/` - a plain name routes |
| a bare `app/Button.tsx` exporting `default` or a route role | `_Button.tsx` - `_` keeps a file or folder private; one exporting neither is support code |
| `<folder>/[id].tsx` | `<folder>.tsx` beside the folder, with `export const Params = { id: "" }` - see [Params](#params) |
| `[id]/` | `export const Params = { id: "" }` on the folder's `index` |
| `[...rest].tsx` | `export const Params = { rest: [] as string[] }` on the folder's `index` |
| `app/<folder>/[...].tsx`, `app/[...].tsx` | a rest param on the folder's `index`, the root's too, or the folder's `Catch` |
| a function `default` entry hook, returning a path to redirect | a class `default` whose `new()` throws `Redirect` - [Guarding a page](#guarding-a-page). One taking `route` fails generation; one taking nothing (`export default async () => …`) does not - it renders as a wrapper returning no element, so the page goes blank, and one returning a path throws "must not return a string" |
| an error with a 3xx `status` and `location`, thrown from an entry hook or a route `default` | throw `Redirect` (or a subclass) - only a `Redirect` navigates; another error reaches `Catch` |
| `export const NotFound`, `Route.NotFound` | `Catch` testing `error instanceof NotFound` |
| the root's `Redirect` (router's) and `NotFound` (dev's) | rpc's classes - one `instanceof` on client and server |
| a class `default` rendering around the content | provided to `Layout`, pages and `Catch` - its `render()` unused, except a leaf Component `default`, which is the page |
| `import { hydrate } from "@expressive/dev"` | `from "@expressive/dom"` |
| `runDev`, `DevOptions` from `@expressive/dev/vite` | `expressive dev`, or `expressive()` beside `@expressive/dom/vite` in a hand-written config |
| an `x-expressive-call` header, `{ value }` replies | plain REST - a test double answers `application/json` with the bare value |
| `serve` from `@expressive/dev/server` | `createServer(handler)` over `@expressive/dev/node` in `server.ts` - [Server entry](#server-entry) |
| Node serving files and the shell for any method and path | GET or HEAD only: the file, else the shell for a page route or navigation, else a bare 404 - [handle](#handle) |
| the fetch target's `fetch` falling back to `env.ASSETS` by hand | pages come from `env.ASSETS` below `handle` by default |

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
expressive env                  write env.d.ts and warn of unset keys (@expressive/env)
expressive help [command]       commands, or one command's inputs
node dist/server/index.js       run the built service (default entry: port from index.ts, default 3000; a server.ts: whatever it starts)
```

Nothing is written into the project. The shell, the client entry and the generated router module
are virtual, addressed under `/.expressive/`. The router module regenerates when files appear or
vanish under `app/`, or an edit changes what it generates.

`@expressive/dev/vite` exports the `expressive()` plugin for a hand-written Vite config; add
`@expressive/dom/vite` beside it for hot reload. The CLI adds both and `@expressive/inspect/vite`.
It also exports `runBuild`, which the CLI's build calls.
`config` comes from the root. Server-only API - `compose`, `Current` - is `@expressive/dev/server`;
the built app is `@expressive/dev/fetch` or `@expressive/dev/node`. The build generates them over
`compose`, passing its `api` and `pages` - entry plumbing, not arguments to pass by hand.

### Prerendering

`expressive dev build` renders each page in Node with `renderToString` from
`@expressive/dom/server` after the build, and writes it to `dist/client/<path>/index.html`: the
markup goes in `#root`, its hoisted `<title>`, `<meta>` and `<link>` go ahead of the shell's own
`<title>`, and the style rules it used go in a `<style>`. The client hydrates a page prerendered
for its own path, adopting the markup in place, and renders anything else fresh. Before hydrating
it loads the route modules that page's render used, so a lazy page or layout renders without
suspending, and a layout part reading state its page sets - a table of contents beside the page -
adopts the markup too. A route with a `default` export still pauses a tick on entry.

`--no-html` (or `runBuild(root, { html: false })`) leaves every page to the browser. If
prerendering fails as a whole - a shell without an empty `<div id="root">`, a bundle that will not
load, a `paths()` that throws - the build warns and keeps the client-only output.

Only pages that need nothing at request time are rendered. A route below a required or rest
`Params` is skipped unless its module exports `paths()`, returning the absolute paths to render:

```tsx
// app/blog.tsx
export const Params = { slug: "" };

const posts = import.meta.glob("../posts/*.md");

export const paths = () => Object.keys(posts).map(file => `/blog/${file.split("/").pop()!.slice(0, -3)}`);
```

`paths()` is bundled with the client code, so it has no Node APIs - list from static imports,
`import.meta.glob` or an absolute-URL `fetch`. A listed path no route matches warns and is skipped.

A page that needs the server while it renders stays client-rendered, and the build never runs
server code. In the build, `api/` call stubs stop at the server: a call aborts that page's render
and leaves that page to the browser, counted in the build's summary. So a module importing calls
still lets `/privacy` and `/terms` prerender, while a dashboard that loads its data on render does
not.

- A call from `new()` counts; one from an event handler or effect never runs.
- A default class or `Layout` that calls the server leaves every page below it to the browser.
- A `paths()` that calls the server lists nothing.

A page that throws `Redirect` or `NotFound` stays client-rendered and is counted once in the build summary. Rendering nothing, another throw or taking over 30 seconds warns per page.
An async `new()` on a default class settles before render; a rejection fails that page. A class built during render may reject after its page renders and warn.

A default class runs `new()` before render; other classes run it during render. Effects never run at build, so DOM listeners and browser-only reads
belong in effects; `typeof window` tells the build apart, since `import.meta.env.SSR` is false
there. A module that reads `window` or `document` at load fails the step, leaving every page to
the browser.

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
