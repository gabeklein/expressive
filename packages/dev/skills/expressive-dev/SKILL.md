---
name: expressive-dev
description: Expressive app host (@expressive/dev) - expressive dev and dev build over Vite with @expressive/dom, a generated route tree, inspect and rpc. Use when working in an @expressive/dev app - layout, route modules, api/ routes, calls and gates, commands.
---

# @expressive/dev

App host: `expressive dev` and `expressive dev build` over Vite, rendering with `@expressive/dom`, routing with `@expressive/router` from a generated tree, `@expressive/inspect` on the dev server, server calls through `@expressive/rpc`.

```bash
npm install @expressive/dev @expressive/mvc
```

tsconfig: `"jsxImportSource": "@expressive/dev"` - dom's runtime and its `Model` augmentation. `include` must list `api`, `index.ts`, `index.dev.ts` beside `app` - nothing imports them: `["app", "api", "index.ts", "index.dev.ts", "env.d.ts"]`.

`@expressive/dev` exports `Route`, `Router`, `Redirect`, `NotFound` and rpc's `HttpError` family, plus `Link` and `NavLinks` and `render`, `style`, `Css`, `Style`, `Portal`, `Fragment`, `createElement` and `JSX` from `expressive-dom`. `Model`, `Component` and instructions come from `@expressive/mvc`. The dev server's inspector is `expressive-inspect`. Per-symbol contracts are JSDoc on hover.

## Layout

```
app/                  file-based routes - frontend only; a remote.ts or remote/ with no route in it fails generation
  index.tsx           /            exports: Page, Layout, Loading, Catch, label, Router, default
  about.tsx           /about       leaf
  blog/index.tsx      /blog        folder = scope; its index is the page
  post.tsx            /post/:slug  export const Params = { slug: "" } - see Params
  room/index.tsx      /room/:id    export const Params = { id: "" } - the folder moves below it
  convoy/index.tsx    /convoy      the list
  convoy.tsx          /convoy/:id  export const Params = { id: "" } - the detail, under convoy/index
  docs.tsx            /docs/*      export const Params = { path: [] as string[] } - rest
  format.ts           -            no route role exported - a support module
  _ui/                -            private, at and below
app.tsx | src/app.tsx single root component instead of app/ (default export)
api/                  optional server code under /api: HTTP routes, calls, folder gates - see api/ routes
index.ts              optional server settings: export default config({ port, handle, target }) - see Settings
server.ts             optional server entry over the built app, /fetch or /node (server.ts, below)
index.dev.ts          optional, dev only: index.ts's settings plus env() - see env and index.dev.ts
index.html            optional shell (#root and the entry script injected if missing)
vite.config.ts        optional, merged under the host's
.env, .env.*          optional - see Environment
```

- A plain name is a route. `_name`, `_name/` - private at and below: never a route, never callable, not importable by the client from `api/`. `*.test.*`, `*.spec.*`, `*.d.ts` - never routes.
- `app/`: a file is a route when it exports `default`, `Page`, `Layout`, `Loading` or `Catch`; otherwise a support module. `name.tsx` beside `name/index.tsx` fails generation - both serve `/name` - unless `name.tsx` has a required `Params` key (see Params).
- `app/`: `Params` without a route role fails generation; a module re-exporting with `export *` isn't routed (warns) - list route exports by name.
- `(name)`, `[id]`, `[...]` names fail generation in one message naming what each became (`about.tsx`, a `Params` export, a `default` or rest param), then the plain files that route once they're gone - prefix `_` on any that shouldn't.

## Route modules

- `Page` - a function (params via `Route.get().match`) or `class Page extends Route` (from `@expressive/dev`) with `this.match`, fields and `render()`.
- `Layout` - wraps the folder's pages; `children` is the content slot.
- `Loading` - placeholder for the slot of the `Layout` beside it, for any page below still loading code, a default guard or data, until a nested `Layout`. A page's own `Loading` covers it first. Shown on cold arrival only - in-app navigation holds the current page (`Router.get().navigating`).
- `Catch` - error boundary for the folder, given `{ error, retry }`. Handle `error instanceof NotFound` here. An unmatched path below the folder also throws `NotFound`; without `Catch`, the root shows a plain 404 or generic error.

```tsx
import { NotFound, Redirect } from "@expressive/dev";
export function Page() {
  if (!record) throw new NotFound();
  if (!session) throw new Redirect("/login");
  return <article>{record.title}</article>;
}
export const Catch = ({ error, retry }) => error instanceof NotFound
  ? <p>Not found</p> : <button onClick={retry}>Try again</button>;
```

`Catch` replaces its folder's `Layout`. A folder `Catch` claims unmatched paths below it. A redirect immediately followed by another shows `Catch`; `a → b → c` stops at `b`.

- Throw `Redirect` or `NotFound` while a route decides - in render or a `new()` under it, async included. From an event handler or effect, `Route.get().goto(path)`.
- A `Redirect` to another origin or a path no route serves loads it in full (`window.location.assign`).
- A `Catch` for its route's own refused `default` renders outside the route's context - `X.get()` there does not find the default.
- Hot reload keeps a class `default` and its state through edits to render, `Page` or methods; an edit to its fields, `new()` or `Params`, or a changed `default` export, rebuilds it. A hot update retries a shown `Catch`.
- `label` - names the route for breadcrumbs (`Route.get().parent.label`). `const` string literal only - inlined into the tree; anything else fails generation. A folder's `index.tsx` labels the folder - or, with no other routes inside, the one route it collapses to (`Route.get().label`).
- `Router` - root `index.tsx` only: a subclass of `Router` from `@expressive/dev` (not router's `BrowserRouter`), mounted in its place - override `navigate()`, add methods. `Router.get()` and the subclass's `get()` both find it. Prerendering constructs it and runs `new()` without `window` - guard what touches it there.
- `default` → `Layout` → `Page` is the content order; each is optional. A missing export passes content through. In a leaf, `default` is the page; `Page` still works.
- A class `default` is built before render, during the navigation hold. It is destroyed after navigation settles away, rebuilt on re-entry or a param change. Guard in `new()`; it may await and throw `Redirect` or `NotFound`. `new()` runs once per instance, so a sign-out guard there does not re-run - read the session while rendering when the page must react. Its effects start in the browser only, never in server render or prerender. `Layout`, the pages below and the folder's `Catch` render in the route's context, where `X.get()` finds it and the Models it constructs in its fields - not an instance it merely holds (`feed = shared`, `cart = Cart.new()`). Its `render()` is unused except in a leaf, where a Component `default` is the page, inside `Layout`. A leaf Model without `Page` renders nothing and warns. A function index default that never reads `children` warns when the module has `Page` or `Layout` or the folder has routes below.
- A function `default` renders as a wrapper, or as a leaf page. Text-only pages need a fragment; returning a string fails with the module name. A class `default` neither Model nor Component throws when its route loads.
- `paths` - below a required or rest `Params`, the absolute paths a prerendering build renders; may be async. Bundled with the client - no Node APIs; use static imports, `import.meta.glob` or an absolute-URL `fetch`.

Each module is its own chunk, loaded on first entry, unless it is the root or exports `Loading` or `Catch`.

Other file types route through a Vite plugin declaring `api.expressive.routes` - `{ extensions, compile(source, path) }`, `compile` giving the module as JavaScript, optionally `{ code, label, meta }`. Such a file is a route by its plain name and its `default` is the page; its `index` is the folder's page, beside an `index.tsx` that keeps the `Layout`. `label` and `meta` land on the route - an `export const label` wins over the compiled one; `meta.order` sorts siblings. A path served twice fails generation. With no Vite config, an installed `@expressive/mdx` is added for `.mdx`; with one, add its `mdx()` plugin there.

```tsx
// app/me/index.tsx
import { Redirect } from "@expressive/dev";
import { Component, get, set } from "@expressive/mvc";
import { Session } from "../session";
import * as account from "../../api/account";

export default class Me extends Component {
  session = get(Session);
  profile = set(() => account.profile()); // set(account.profile) - a defaulted or rest first parameter gets "profile"

  protected new() {
    if (!this.session.me) throw new Redirect("/signin");
  }
}

export function Page() {
  const { profile } = Me.get();
  return <h1>Hi, {profile.name}</h1>;
}
```

## Params

A route's URL params are its `Params` export - navigation info, not state: where the user is now.

```tsx
// app/room/index.tsx - /room and /room/:id; notes.tsx beside it serves /room/:id/notes
import { Model } from "@expressive/mvc";
import { enter } from "../../api/room";

/** URL params for everything in room/. */
export const Params = { id: "new" };

export default class Room extends Model {
  name = "";

  protected async new() {
    const { id } = Params;
    this.name = await enter(id);
  }
}
```

```tsx
// app/room/notes.tsx
import { Params } from ".";
export const Page = () => <h1>Notes for {Params.id}</h1>;
```

- An object literal; keys are segments in order, each value the type and default. `""` or `0` - the URL must supply it. Another string or number - the bare path's default. `[] as string[]` - the rest of the path: last, never required. Only trailing params take defaults.
- On a leaf, params follow its name: `blog.tsx` with `{ slug: "" }` → `/blog/:slug`. On a folder's `index`, the whole folder moves below them and serves no children without them - `/room/notes` is room "notes".
- List and detail: `convoy/index.tsx` is the list at `/convoy`; `convoy.tsx` with `{ id: "" }` serves `/convoy/:id` under `convoy/index`'s `default`, `Layout` and `Catch` - every `/convoy/*` URL passes through `convoy/index`. A detail with routes of its own (`/convoy/:id/log`) needs the param on the index instead.
- A static name wins over a param at its level: beside `convoy/maker/index.tsx` with `{ id: "" }`, `/convoy/maker/3` is the maker and `/convoy/maker` a 404 in `convoy/index`'s `Catch` - never convoy "maker". A param can't take a static sibling's name.
- A rest param on an `index`, the root's included, gets what no route below claims - `app/index.tsx` with `{ path: [] as string[] }` and `Page = () => Params.path.length ? <Legacy /> : <Home />` hands unclaimed paths to a legacy app, a 200 with no `Catch`. A path that fits a param route but fails it - a non-number, a static sibling's name - still 404s. A folder with a `Catch` keeps its unmatched paths, unless a param sits on or above it. Read it in the index's `Page` - not its `default` or `Layout`.
- A default serves the bare path and the param path: `/room` and `/room/new` render alike, as separate visits - moving between them remounts the level: `default` rebuilt, `Layout` rendered afresh. A relative link on the bare path fills the default (`notes` on `/room` → `/room/new/notes`), as does `Route.get().goto({ id })` on the route declaring them.
- A number that doesn't convert, or a missing required segment, doesn't match - the parent's `Catch` shows the 404 and nothing at the level loads.
- Read through `import { Params } from "."` (`".."` a level up; `import { Params as Org } from ".."` to read several). Typed from the literal; JSDoc on a key shows on hover. The import pulls in only the params, not the index's Model or calls.
- A read resolves during a render under the route - subscribing, so a param change re-renders - and while dev builds the level's `default`: field initialisers and `new()` before its first `await`, Models it builds then included. Elsewhere it throws - after an `await`, in an event handler or callback, in a class `Page` or `Layout`'s field initialisers, from outside the route: copy it where it resolves, `const { id } = Params`.
- State that depends on a param lives on the level's `default`, which digests it while built; a param change rebuilds only that default. Other Models take it from there (`Room.get()`) or read in render.
- A screen held through navigation reads the params it last matched; a render under a `default` reads the params it was built with. A `Catch` reads its level's when the error came from inside it.
- Prerendering: a defaulted bare path renders like a static page; a required or rest param needs `paths()`.
- `api/` verb modules declare `Params` the same way and read them in the request, across `await`. A call module can't.
- Fail generation: a spread, computed key, imported object or other value type; a required key after a default; a rest before the end; a rest beside other keys in an `index`, or in one without `Page`; named `Params` at the root; a leaf with params beside a folder whose index declares `Params`, or with no required key beside an index page.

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

Nothing is written into the project - the shell, entry and route tree are virtual under `/.expressive/`. `@expressive/dev/vite` exports `expressive()` for a hand-written Vite config - add `@expressive/dom/vite` for hot reload and `inspect()` from `@expressive/inspect/vite` for the relay. Server code runs on Vite's module runner in dev, with Node's `import.meta`.

## Settings

`index.ts` default-exports `config({ ... })` from `@expressive/dev` - identity, types the settings: `target`, `port`, `handle`. Any other key fails dev and the build by name.

`handle({ request, env, ctx, next })` is fetch middleware around every request the host forwards - `api/` calls and routes, pages, static files. Return a `Response` to answer, nothing to pass.

```ts
// index.ts - db is SQLiteConnection.new(types, "app.db"), skill expressive-sql
export default config({
  handle: ({ next }) => db.session(() => next()),
});
```

- Nothing returned: `next()`'s reply if called, else `next()` is called - after `handle` returned, outside anything it wrapped. Other return values throw. `next()` once, and only until `handle` returns.
- Returning nothing is for a `handle` that doesn't wrap the app (a check, a log). A wrapping `handle` returns the wrapper with `return next()` inside: `({ next }) => db.session(() => next())`. Never `async ({ next }) => { await db.session(...); }` - `next()` is never called inside the session, so the app runs after it closed and fails with its error; dev warns once on a 5xx after a `handle` that returned nothing.
- `next(request)` forwards a rewrite; a non-`Request` argument throws - wrap callbacks: `db.transaction(() => next())`. Read the body through `request.clone()` to still pass it on.
- `next()` resolves a `Response` with mutable headers (101 as is); a throw below resolves its error reply. A discarded reply's body is cancelled.
- Outside the request's scope: `Current`, `Cookies`, `get(Model)` throw in `handle`, work inside `next()`. Cookies go on the returned `Response`; after-work through `ctx.waitUntil`.
- A thrown `HttpError` answers its status - a call's error on a call, else JSON `{ message }` (`Redirect` sets `Location`). Else a logged 500, message in dev only.
- Below it: an `api/` call or route under `/api`, else the file or `<path>/index.html` - Node: from `dist/client`; `fetch` target: from `assets`, default `env.ASSETS`; dev: from `public/`. Else the shell (`200.html`, else `index.html`) for GET or HEAD outside `build.assetsDir` - 200 where a page route matches, 404 for an unmatched navigation (`accept` has `text/html`), so `Catch` handles `NotFound`. Else a bare 404 - a stale chunk never gets HTML. Built, other methods get 404. Single-file (`app.tsx`): every navigation gets the shell with 200.
- With a non-root Vite `base`, `api/` serves under `<base>api`; pages don't route under one yet.
- Page routes are `app/` files exporting `Page` or a leaf `default`. A route the scan can't see (custom root `Router`, `<Route>` in a `Layout`) gets the shell with 404 on a deep link - a page with a rest `Params` claims its paths for a navigation; other requests there get the bare 404.
- Dev skips it for Vite's requests: outside `base`, `/@vite/*`, `/@id/*`, `/@fs/*`, `/node_modules/*`, `/.expressive/*` but calls, `/__inspect`, `/__open-in-editor`, `server.proxy` prefixes, bare `?import`/`?url`/`?raw`, source files outside `public/`. Calls and `/api` paths never skip. A passed request that is neither file nor navigation continues to Vite's middlewares with `handle`'s headers and forwarded request. Navigations get the shell first - a `vite.config.ts` plugin serving pages from its `configureServer` middleware needs `enforce: "pre"`.

`env` - the request's bindings, below.

Tests: `compose(settings)` from `@expressive/dev/server` - `handle` over a stubbed `assets`, no `api/` routes: `await compose(settings)(new Request("http://x/a"), { assets: { fetch: async () => new Response(shell) } })`. Options also take `env` and `ctx`. Test a route's logic as a plain function in a `_` helper beside it that the route calls with what it reads: `export const GET = () => photo(Params.id)`, then test `photo("7")`.

## server.ts

Without it, `dist/server/index.js` is a server on `port` (Node) or the app plus `index.ts`'s named exports (fetch target). A root `server.ts` replaces that - bundled as the entry, its exports kept. It imports the app (`handle`, `api/`, pages, the shell):

- `@expressive/dev/fetch` - `{ fetch(request, env?, ctx?) }`. Names the interface, not the deploy target: Bun on the node target imports it too. Pages from `env.ASSETS` on the fetch target, `dist/client` on Node.
- `@expressive/dev/node` - a Node listener `(req, res)` over `dist/client`, node target only. Answers every request - `express().use(handler)` runs nothing after it. An unreadable request gets 400.
- On Node, `env` is the host's plain object (anything else ignored) over `process.env` and `.env`.
- `target` still picks the bundling - Node keeps `node_modules` installed, fetch bundles every dependency.
- Server build only: a client import fails the build, any import fails `expressive dev` (dev never runs `server.ts`), elsewhere they throw - unit-test `handle` through `compose`.
- Node: `dist/server/index.js` fills `process.env` from `.env` unless `--no-env`, then re-exports `server.ts`'s default. Other exports stay in `app.js`.
- `node dist/server/index.js` serves only what `server.ts` starts - `export default app` alone exits. It is for hosts that serve a default export: Bun, on its own port (`PORT`, else 3000), not `settings.port`. Bun passes its `Server` as `env`; the app ignores it.

```ts
// server.ts - Node
import { createServer } from "node:http";
import handler from "@expressive/dev/node";

createServer(handler).listen(8080);
```

```ts
// server.ts - Bun
import app from "@expressive/dev/fetch";

export default app;
```

- A `server.ts` importing neither builds with a warning - it serves none of the app.
- On the fetch target, `index.ts` exporting anything besides its default fails the build once `server.ts` exists - export those from `server.ts`.

## api/ routes

A root `api/` folder beside `app/` is HTTP routes under `/api`, named as in `app/`: `api/logout.ts` → `/api/logout`, `api/photo.ts` with `Params = { id: "" }` → `/api/photo/:id`, `api/index.ts` → `/api`. Each file is a verb module, a call module, or - named `_store.ts` - a helper that exports anything and is never a route. `*.test.*`, `*.spec.*`, `.d.ts` are skipped. Routes take no parameters; read the request from `Current`, URL params through `Params` (see Params).

```ts
// api/_store.ts - a helper
export const photo = (id: string) => db.photos.find(id);

// api/photo.ts
import { photo } from "./_store";

export const Params = { id: "" };
export const GET = () => photo(Params.id);

// api/account/index.ts - the folder's gate
export default () => {
  Session.new(); // async new() throws Unauthorized to refuse
};

// api/account/me.ts
export const GET = () => Session.get().user;

// api/legacy.ts - mount a fetch handler (Hono, an auth library) on /api/legacy and below
export default () => legacy.fetch;
```

- `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS` answer that method on the module's path. Returned value: `Response` as is, object/array as JSON, string as text, nothing 204. HEAD runs `GET` without the body. Other methods: 405 with `Allow`. OPTIONS is never synthesised - CORS and preflight go in `handle` or a folder gate.
- HEAD runs `GET`'s side effects, and GETs get prefetched - nothing that changes state on `GET`. Logout is `POST`.
- A throw other than `HttpError` in a route or gate: logged 500, message in dev only.
- `default` outside a folder `index.ts`: catch-all for every method on its path and below it where no deeper route matches - the rest in `Current.get().params["*"]`. Routes take no arguments, so return the handler - a returned function (from a verb too) is called with `(request, env, ctx)`. The path is not rewritten - give the mounted app its base path (`basePath("/api/legacy")`). Bind a `fetch` that needs `this`.
- `default` in a folder `index.ts`: the folder's gate, before every route below, outermost first, on unmatched paths too. Finish to pass, throw to refuse (`HttpError` → its status as JSON `{ message }`, else logged 500), return a `Response` or fetch handler to answer, `Current.get().next()` to wrap. Its Models are `X.get()`-able below until the request ends. Sees its own folder's params; routes see the full match's.
- No route for the path, or an `index.ts` with only a gate: JSON 404, never the shell.
- Exact, case-sensitive, on decoded segments (`/api/caf%C3%A9` → `api/café.ts`); fixed beats a param beats a rest or `default`, no backtracking - `/api/admin/users` 404s under `api/admin/` without `users`. So `api/convoy.ts` with `Params = { id: "" }` serves `/api/convoy/:id` under `api/convoy/index.ts`'s gate, and `api/convoy/maker.ts` keeps `maker` from ever being an id. A bad `%` escape is 400; an empty segment never matches, except inside a rest after its first.
- Params arrive decoded, slashes included - never join one onto a file path.
- A module serves verbs or calls, never both. Verb module: verbs or a `default`. Call module: async functions, each a call. Either may export `Error` subclasses and types. The app imports a call and gets a typed stub; it runs on the server. A call is `POST /api/<module>/<name>`, `content-type: application/json`, its body an object keyed by parameter name - one destructured parameter is the body itself, a rest one a key holding an array, none no body (an array by position also works - provisional). Reply: the value as JSON, 204 for `undefined`, or `application/problem+json` with `type` naming the error class. A call URL is always the call's: another method is 405, another content-type 415, `Sec-Fetch-Site: cross-site` 403 - verbs other than `GET`/`HEAD`/`OPTIONS` refuse cross-site too. Parameter names are part of the wire. Always `POST` - export `GET` to serve a GET.

  ```ts
  // api/account/index.ts - verbs; its default gates account/ and the call file beside it
  export default () => void Session.new();
  export const GET = () => Session.get().user;

  // api/account.ts - calls
  export class Taken extends Error { status = 409; }
  export async function rename(name: string) { /* throw new Taken(...) to refuse */ }

  // app/me/index.tsx
  import { rename, Taken } from "../../api/account";
  ```

  - A call file beside a same-named folder belongs to it: the folder's gates run before its calls, its `index.ts` serves the verbs at the path. A call named like a route in the folder fails the build (dev logs it on save). An `index.ts` is never a call module.
  - Folder gates run before a call as before a verb - a refusal rejects it with the gate's error, gate Models are `X.get()`-able in it, `next` wraps it.
  - An `Error` subclass a call module exports rejects on the client as the same class, fields kept - a gate's too. A gate answering a call with its own `Response` - not JSON 2xx or 204 - rejects it with an `HttpError` of that status and its body text. One from a verb module arrives as an `Error` with its message and fields - declare an error the client must catch in the call file and import it into the gate. `type` and `detail` are the reply's: an error class declaring either fails the build.
  - Only calls the client build imports are callable. Dev: every call of every call module, from the first request.
  - Static paths only: a call module below a folder with `Params` fails the build - take the id as an argument.
  - The client may import a call module's calls, `Error` subclasses and types - nothing from a verb module or a helper.
  - Guarding a page: its route `default`'s `new()` awaits a call, so the folder gates run before anything renders. A `Redirect` (or a subclass) navigates - any other error, 3xx `status` included, reaches `Catch`; its `retry` builds the default again. A param page passes the id as an argument: `await members(Params.id)` in the default's `new()`, on the pages below a folder's index too. Every call still runs its gates.
- `Cookies` (from `@expressive/dev/server`): a subclass declares cookies as fields; `AppCookies.get()` reads this request's and `AppCookies.set({ ... })` sends `Set-Cookie` with the reply. `Current` is the lower level, in calls, gates and routes: `.request`, `.url`, `.cookies`, `.params`, `.env`, read-only, and `setHeader(name, value)`. Gates and routes also read the body and reply through it - `json(check?)`, `text()`, `send`, `ctx` - `expressive-rpc/SKILL.md#replying-from-a-gate-or-route`.
- Values beyond JSON (`Date`, `Map`, `BigInt`, …) cross calls tagged - `expressive-rpc/SKILL.md#values`.
- Process-wide state: a module-level `X.new(Context.root)`, found by `get()` from any call.
- Fail dev and the build: a route with no verbs, no `default` and no calls (a gate-only `index.ts` is fine); `default` beside verbs outside `index.ts`; a class gate; other runtime exports from a route - a sync function, a non-`Error` class, a value, a re-export (types fine; `api/index.ts`'s reserved); a call under a param; `export *` in a route (build only - list verbs by name); a parenthesised or bracketed name; a name starting with `:` or `*`; two modules on one path (`api/dev.ts` + `api/dev.tsx`); verbs or a `default` beside calls in one module, calls in an `index.ts`, verbs in a file beside its folder (`api/dev.ts` + `api/dev/`); a call named like a route in its folder, or one error class name exported by a call file and its folder's `index.ts` (build; dev logs on save); `app/api/`, `app/api.tsx`, `public/api/` beside `api/`, any case; a client import from a verb module or a helper, through aliases too.
- Dev loads routes per request on the module runner - edits to routes and their helpers, and added, removed or renamed files, land on the next one. A save logs these errors; a broken route's requests answer a 500 naming it; a helper that doesn't parse fails only the routes importing it. Never prerendered.

## env and index.dev.ts

`handle`'s `env` and `Current.get().env`:
- `fetch` target: the host's `env` object as is.
- Node and dev: read-only over `process.env`, `.env` files and `index.dev.ts`'s `env()` (dev). Live objects from `env()` (`DB`) always come through; strings from the shell or `.env` override `env()`'s strings (wrangler's production `vars`); `process.env` beats `.env`.

`expressive dev` reads `index.dev.ts` in place of `index.ts` when it exists; the build never does, so its imports reach no bundle. It imports `./index` (no extension - no tsconfig flag), sets `settings.env`, default-exports the settings. `env` set in `index.ts`, a `bindings` export, or no default export in `index.dev.ts` fails dev and the build.

- `env()` runs once per dev server, again only after a throw - changing it needs a restart. `null`/`undefined` binds nothing.
- `{ ...env }` and `Object.keys(env)` see only `env()`'s keys on Node and in dev - read keys by name.
- `Env` carries the keys `expressive env` declares in `env.d.ts`, plus an app's `declare module "@expressive/dev" { interface Env { … } }`.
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
import { config } from "@expressive/dev";

declare module "@expressive/dev" { interface Env { DB: D1Database } }

export default config({
  target: "fetch",
  handle: ({ env, next }) => db.session(() => next(), d1(env.DB)),
});

// server.ts
import type { Env } from "@expressive/dev";
import app from "@expressive/dev/fetch";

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
import type { Env } from "@expressive/dev";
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
import { env } from "@expressive/dev";

const db = connect(env.DATABASE_URL);
```

- `env` reads keys on the server; in the browser only `PUBLIC_` keys, read at build - any other throws. A custom prefix: `env({ prefix: "CLIENT" })` from `@expressive/env/vite` in `vite.config.ts`, which replaces the host's.
- The same files fill `process.env` in dev, during `dev build` and at the built server's boot, for dependencies that read it - keys already set and `NODE_ENV` are left alone. `--no-env` skips this; `env` reads the files either way. Elsewhere - a script, a tool, a `--no-env` app opting back in - call `registerEnv()` from `@expressive/dev/server` first.
- Mode is `NODE_ENV`, for client and server alike - `development` in dev, `production` for a build and a built server it is unset for. Files load from the working directory; a `vite.config.ts` `root` elsewhere splits the two sides.
- Types: run `expressive env` (a `prepare` script fits) - dev does not create `env.d.ts`, only refreshes it on `.env` changes.

## Prerendering

`expressive dev build` (and `runBuild` from `@expressive/dev/vite`) builds, then renders each page with `renderToString` (`expressive-dom/SKILL.md#server-rendering`) to `dist/client/<path>/index.html` - markup in `#root`, its `head` ahead of the shell's `<title>`, its `css` as a `<style>`. The client hydrates a page prerendered for its path - after loading the route code that page's render used, so a lazy page or layout renders without suspending (a `default` export's entry still takes a tick) - and renders anything else fresh. `--no-html` / `{ html: false }` opts out; a failure of the whole step - no empty `<div id="root">` in the shell, a bundle that will not load, a throwing `paths()` - warns and keeps the client-only build.

- Rendered: every page with no required or rest `Params` above it, plus what `paths()` lists below one. A listed path no route matches warns and is skipped.
- Server-bound pages stay in the browser - the build never runs server code. During a page's render, calling an `api/` call (`new()` included) aborts that page alone, counted in the summary. A call from an event handler or effect never runs, so its page still renders. A default class or `Layout` that calls the server leaves every page below to the browser. A `paths()` that calls the server lists nothing.
- A page that throws `Redirect` or `NotFound` stays client-rendered and is counted once in the summary. Rendering nothing, another throw or taking over 30s warns per page. A default class awaits `new()` before render; its rejection fails the page. A class built during render may reject later and warn.
- `new()` runs at build and effects do not - DOM listeners and browser-only reads belong in effects. `typeof window` detects the build (`import.meta.env.SSR` is false); a module reading `window` or `document` at load fails the whole step.
- The empty shell is kept as `200.html`; the built service serves `<path>/index.html`, then it. A static host should fall back to `200.html`. One that falls back to the root `index.html` (Cloudflare Pages without a `404.html`) still boots the right page, after showing the home page until scripts load.
