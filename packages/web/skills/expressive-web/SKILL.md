---
name: expressive-web
description: Web apps on Expressive (@expressive/web) - pages from files, server functions and database classes imported straight into pages, api/ routes, gates, prerendering, images and the HTML document, with expressive dev and dev build over Vite. Use when starting or working in an @expressive/web app - layout, route modules, params, api/ routes, calls and gates, static builds, Node, Bun or Workers deploys, commands.
---

# @expressive/web

**Building an app, or adding a feature to one: read [app.md](app.md) and start.** It covers state, pages, server calls, database, sign-in and styles in one tested example, and says when to open anything else - this page included.

`expressive dev` and `expressive dev build` over Vite, rendering with `@expressive/dom`, routing with `@expressive/url` from a generated tree, `@expressive/inspect` on the dev server, server calls through `@expressive/rpc`. Import all of it from `@expressive/web`; the packages below it need no install. For `api/` with no pages ever, install `@expressive/dev` instead.

```bash
npm install @expressive/web @expressive/mvc
```

- A page imports an async function from `api/` and calls it - no endpoint or client to write ([Calls, routes and gates](#calls-routes-and-gates)). A `@expressive/sql` or `@expressive/postgres` entity imports the same way ([Database classes](#database-classes)).
- Pages needing nothing at request time are HTML files after a build ([Prerendering](#prerendering)). The rest render in the browser - there is no per-request server rendering.
- `.mdx` pages, docs sites and blogs: install `@expressive/mdx` (`expressive-mdx`).

tsconfig: `"jsxImportSource": "@expressive/web"` - dom's runtime and its `Model` augmentation. `include` must list `api`, `index.ts`, `index.dev.ts` beside `app` - nothing imports them: `["app", "api", "index.ts", "index.dev.ts", "env.d.ts"]`. JSX source an app imports from another package, as in a monorepo, takes the same `jsxImportSource` in that package's tsconfig, and `web` and `mvc` as its peer and dev dependencies for types; it runs on the app's.

`@expressive/web` exports `config`, `env`, `Route`, `Router`, `Redirect`, `NotFound` and rpc's `HttpError` family, plus `Link` and `NavLinks` and `render`, `style`, `Css`, `Style`, `Portal`, `Fragment`, `createElement` and `JSX` from `expressive-dom`. `Model`, `Component` and instructions come from `@expressive/mvc`. The dev server's inspector is `expressive-inspect`. Per-symbol contracts are JSDoc on hover.

Style with `style()` from a `Css` pack (`expressive-dom/SKILL.md#styles`). Px lengths are numbers: `padding: [8, 16]`, `fontSize: 14`, `lineHeight: 20`, `border: [1, 'solid', '#ddd']`.

Under pnpm the skills of the packages below are not in the app's `node_modules/@expressive`: `expressive-dom` and `expressive-url` are at `$(realpath node_modules/@expressive/web)/../<pkg>/skills/`, `expressive-rpc` and `expressive-inspect` beside `realpath` of the `dev` there.

## Files

Read one when the task is in it:

- [routes.md](routes.md) - ordering or hiding a folder's pages (`pages`, `index.json`), placing a route inside a `Frame`, routing by hand in `render()`, `catch()` and `fallback` on a Route, breadcrumb `label`, `reset()`, redirects from `Default`; a param with a default, a number or `[...rest]`, or `go({ id })`; page file types from a Vite plugin; a file name or export that fails generation.
- [api.md](api.md) - an `api/` route with params, a catch-all or a mounted fetch handler (Hono, an auth library); a gate that answers, wraps or reads params; what a call sends and replies; re-exporting calls; a call or entity import that fails or 404s; an `api/` with no app.
- [server-modules.md](server-modules.md) - before adding or changing a `_index.ts` or `_name.ts` in `app/`.
- [server.md](server.md) - `index.ts` settings and `handle` middleware, `server.ts`, `index.dev.ts`, bindings on `env`, `.env` loading, Bun or Cloudflare Workers, a `scheduled` job, a Vite config, testing `handle`.
- [document.md](document.md) - `<html>`, `<head>`, a script before first paint, `<img>` files, what a build prerenders and why a page was left out, static hosting.

## Layout

```
app/                      file-based routes - frontend only; (name) routes, the rest is code
  index.tsx               /               default: the root route
  (about).tsx             /about          leaf
  (blog)/index.tsx        /blog           folder = scope; its index is the folder's route
  (post)/[slug].tsx       /post/:slug     a param
  (order)/index.tsx       /order          the list - a function, the folder's page alone
  (order)/(new).tsx       /order/new      a static name beats the param beside it
  (order)/[id]/index.tsx  /order/:id      the detail, framing the routes below it
  (order)/[id]/(log).tsx  /order/:id/log
  (docs)/[...rest].tsx    /docs/*         rest
  (admin)/_index.ts       POST /admin/<call>         folder's server module - server-modules.md
  (admin)/_report.ts      POST /admin/report/<call>  named server module
  format.ts               -               plain - code, never a route
  ui/                     -               plain - code, never routed
app.tsx | src/app.tsx     single root component instead of app/ (default export); neither - api/ alone
api/                      optional server code under /api: HTTP routes, calls, folder gates
index.ts                  optional server settings: export default config({ port, handle, target }) - server.md
server.ts                 optional server entry over the built app, /fetch or /node - server.md
index.dev.ts              optional, dev only: index.ts's settings plus env() - server.md
index.html                optional, instead of an `<html>` in the root `Frame` (#root and the entry script injected if missing)
vite.config.ts            optional, merged under the host's
.env, .env.*              optional - see Environment
```

- Parentheses mean "routed", in `app/` for files and folders, in `api/` for files only - `api/` folders are plain. Everything else is code.
- `*.test.*`, `*.spec.*`, `*.d.ts` - never routes.
- House style: a route module holds its own page or Route class, never a re-export; support files beside it import the route from `"."`.

## Route modules

A route module's default export is its route - the only export that counts; exporting a class there binds it to that place in the tree. Each module but the root is its own chunk, loaded on first entry - the `fallback` above covers it.

- A function, or a `Component` class from `@expressive/mvc` (a `Form` subclass included): a page - a leaf's, or on a folder's `index` the folder's own path alone. It never frames: the routes below its folder render without it, inside the nearest Route above - a list at `(order)/index.tsx` beside `(order)/[id]/` needs no Route to leave the detail alone. Its state is its own.
- A class extending `Route` from `@expressive/web`: the route and its level's state - fields, `new()` and methods as on any Component; `X.get()` finds it below. Only a Route frames: its `Frame` wraps the routes below, its `Index` is its own path. To frame with a function, make it a Route's `Frame({ children })`. A Route with only fields is a state or gate level with no frame of its own.

A Route's render is built from subcomponents, each bound to the Route - they read its fields, params included, and re-render when those change:

| Hook | Shows |
| --- | --- |
| `Frame({ children })` | Wraps what the level shows. `children` is what the Route resolved to: its `Index`, the matched file route below, or its `Default`. Absent: no frame. |
| `Index()` | The Route's own path - a leaf Route's whole page. Under a rest param, the paths below that no file route matches too. |
| `Default({ path })` | Inside `Frame`, where nothing below the Route matches - an unmatched path, or a `NotFound` thrown below. `path` is the unmatched rest. Not overridden: the `NotFound` goes up to the next Route's, ending at the root's plain 404. |
| `Fallback()` | Inside `Frame` while what it wraps suspends; in place of the Route while its own data does (as `fallback`, unless that is set). |
| `Catch({ error })` | Any other error from the Route or below, in place of the Route, until the path changes or `this.reset()`. `Redirect`s are followed before it sees them. |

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

- Data a page needs before it shows is a required field, `set(fn, true)`, read in `render()` or a hook - its route holds in-app navigation until it resolves, and shows `fallback` on a cold load; a rejection reaches `catch()` or `Catch`. `this.reset()` builds the Route again, loading afresh - after a write, say. An async `new()` holds nothing - its rejection reaches the `catch()` above.
- Guard in `new()`: throw `Redirect` or `NotFound`. It runs once per instance, so a sign-out guard there does not re-run - read the session while rendering when the page must react.
- Throw them only while a route decides - in render, `new()`, a required field. From an event handler or effect, `Route.get().go(path)`.
- Write hooks as methods. An arrow field (`Index = () => …`) sees `this` but doesn't subscribe to what it reads, and editing it reloads the page.
- Style a hook by its key in the Route's map - `style(Blog, { _Frame: { _page: … }, _Index: { … } })` - `_Default`, `_Fallback` and `_Catch` too. The Route's top-level map styles only `render()` output.
- A `Component` class page is its own boundary - its `fallback` (default nothing) covers its data, not the `Fallback` above.
- Every route module is imported in Node, by dev and the build - keep browser globals out of module scope and field initialisers. DOM listeners and browser-only reads go in effects.

## Params

A param is a folder or file named `[name]` in `app/` - navigation info, not state: where the user is now. Static names beside it win, so each level keeps its list, its other pages, its detail and their support files in one folder, as `(order)/` above.

A route takes the params on its path - its own and those above it - as props. A Route class declares the ones it uses as fields; the initial value sets the type and default - `""` or `0` for one the URL must supply:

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

- `id = "new"` is the bare path's default, so `[id]` serves `/room` too and can't sit beside an `(room)/index.tsx`. With `id = ""` it can.
- Values arrive decoded. A prop is typed as the `[name]` module's Route declares the field, else a string.
- A param change builds the Route again - a new id is a new page.
- Typechecking can't see a param's folder: renaming `[id]` to `[key]` leaves a stale `id` field to read its default - rename the fields with the folder.
- `api/` names params the same way, read on `this`: `export function GET(this: { id: string })` in `api/photo/[id].ts` - always strings.

## Calls, routes and gates

```ts
// api/account/index.ts - the gate of account/, (account).ts and account.ts beside it
export default () => void Session.new();   // its async new() throws Unauthorized to refuse

// api/(account).ts - GET /api/account
export const GET = () => Session.get().user;

// api/account.ts - calls at /api/account/<name>
export class Taken extends Error { status = 409; }
export async function rename(name: string) { /* throw new Taken(...) to refuse */ }

// app/(me)/index.tsx
import { rename, Taken } from "../../api/account";
```

- **Call**: an `async` function a page imports from a plain `api/` file. The page gets a typed stub; the function runs on the server. Only calls client code imports are served.
- Argument types are not checked at runtime - anyone can POST a call any JSON. Validate and authorize in the call or a gate.
- An `Error` subclass exported beside the call rejects on the client as the same class, fields kept, and so does `HttpError`'s family (`NotFound`, `Forbidden`, …). Any other error is a logged 500, message in dev only.
- From a plain module the client may import only its async functions, `Error` subclasses, entities and types; from a route, only types. Anything else fails.
- Values beyond JSON (`Date`, `Map`, `BigInt`, …) cross calls tagged - `expressive-rpc/SKILL.md#values`.
- **Route**: `(name).ts`, exporting a function per method, for a client that isn't this app. It takes no arguments - the request is on `Current` (from `@expressive/web/server`). A returned `Response` goes as is, an object or array as JSON, a string as text, nothing as 204. A thrown `HttpError` answers its status.
- Nothing that changes state on `GET` - GETs get prefetched, and `HEAD` runs it.
- **Gate**: a folder's `index.ts` `default`, run before every route and call at or below the folder, outermost first. Return nothing to pass, throw to refuse - returning `true`, `false` or a Model refuses with a logged 500. Models it creates are `X.get()`-able below until the request ends.
- Gates run on calls and routes, never on page loads. Guard a page, and the routes below it, with a required field that makes a gated call, read in its Route's `Frame`:

```tsx
// app/(account)/index.tsx - the gate, or the call, throws new Redirect("/login")
export default class Account extends Route {
  user = set(() => profile(), true);

  Frame({ children }: { children?: Component.Node }) {
    return <main><h1>{this.user.name}</h1>{children}</main>;
  }
}
```

- A `Redirect` that call throws navigates; any other error reaches `catch()` or `Catch`. `api/` imports these, and the rest of the `HttpError` family, from `@expressive/web`.
- `Cookies` (from `@expressive/web/server`): a subclass declares cookies as fields; `AppCookies.get()` reads this request's and `AppCookies.set({ ... })` sends `Set-Cookie` with the reply. `Current.get()` is the lower level: `.request`, `.url`, `.cookies`, `.params`, `.env`, read-only, and `setHeader(name, value)`. A gate or route also has `json(check?)`, `text()`, `send`, `ctx` - `expressive-rpc/gates.md#replying-from-a-gate-or-route`.
- Process-wide state: a module-level `X.new(Context.root)`, found by `get()` from any call.

### Database classes

A plain `api/` module, an `index.ts` or a `_` module may export an entity, and the page imports it and queries it:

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

In a Route: `notes = set(() => Note.query({}, 20), true)`, then `await Note.insert({ text: "Hello" }); this.reset();`.

An entity's `read` and `write` rules are its access control - with neither, nothing is served. A gate covers only requests to the class behind it, and a request to one class can reach the others of its connection, so give every class rules. Read `expressive-orm/SKILL.md#from-a-server-module` first; use it from methods and fields' callbacks, never at module scope or bare in a field initialiser. Addresses, re-exports and failures: [Remote classes](api.md#remote-classes).

## Prerendering

`expressive dev build` renders to HTML every page with no required or rest param above it, plus what a Route's `static paths()` lists below one. A page that makes a server call as it renders stays in the browser - calls from handlers and effects don't count. `new()` runs at build and effects do not. The shell is `200.html`: a static host should fall back to it. The rest: [document.md](document.md#what-a-build-renders).

`<title>`, `<meta>` and `<link>` go in any component (`expressive-dom/server.md#head-elements`). `<html>` and `<head>` are the root Route's `Frame` - [The document](document.md#the-document). `<img src="./harbor.jpg" alt="…" />` builds the file beside the module, resized if `sharp` is installed - [Images](document.md#images).

## Environment

`.env` files are built in - `expressive-env/SKILL.md` covers files, modes, types and editing.

```ts
import { env } from "@expressive/web";

const db = connect(env.DATABASE_URL);
```

- `env` reads keys on the server; in the browser only `PUBLIC_` keys, read at build - any other throws.
- Types: run `expressive env` (a `prepare` script fits) - dev does not create `env.d.ts`, only refreshes it on `.env` changes.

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
node dist/server/index.js       run the built service (default entry: PORT, else port from index.ts, else 3000; a server.ts: whatever it starts)
```

Where no AGENTS.md, CLAUDE.md or installed `expressive` skill points to the guides in `node_modules`, `expressive dev` asks a person at the terminal once whether to add a note to AGENTS.md. With no terminal it prints the guide to read and changes nothing; in CI, neither.
