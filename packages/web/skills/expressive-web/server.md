# Server settings, entry, bindings and deploy

## Settings

`index.ts` default-exports `config({ ... })` from `@expressive/web` - identity, types the settings: `target`, `port`, `handle`. Any other key fails dev and the build by name.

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
- `next(request)` forwards a rewrite; a non-`Request` argument throws - wrap callbacks: `db.transaction(() => next())`. That one rolls back when a gate, route or call below throws, and sends the error reply as is - a query after `next()` then throws, answering 500 in place of that reply: guard it with `if (reply.ok)`, log failures outside the transaction, and await queries in cleanup, as a refused one nobody awaits is logged by the Node and dev servers, and ends a Bun process serving the fetch target. A thrown `Redirect` and a returned `Response`, whatever its status, commit; so does a throw after `send()`, a failed `background` task, and a body that fails while sent, save under `settle`. After-work (`background`) of a route inside one throws where it queries the same connection after the commit - await it, give it a session on its own client, or hold the transaction open with `settle(next())` where committing after the reply is fine. On SQLite and PGlite, code inside one that `fetch`es the app hangs, and every later query with it - call the server function directly. Read the body through `request.clone()` to still pass it on.
- `next()` resolves a `Response` with mutable headers (101 as is); a throw below resolves its error reply. A discarded reply's body is cancelled.
- Outside the request's scope: `Current`, `Cookies`, `get(Model)` throw in `handle`, work inside `next()`. Cookies go on the returned `Response`; after-work through `ctx.waitUntil`, or `Current.get().background(task)` below.
- A thrown `HttpError` answers its status - a call's error on a call, else JSON `{ message }` (`Redirect` sets `Location`). On a call, so does an `Error` class a plain module exports. Else a logged 500, message in dev only.
- Below it: an `api/` call or route under `/api`, else the file or `<path>/index.html` - Node: from `dist/client`; `fetch` target: from `assets`, default `env.ASSETS`; dev: from `public/`. Else the shell (`200.html`, else `index.html`) for GET or HEAD outside `build.assetsDir` - 200 where a page route matches, 404 for an unmatched navigation (`accept` has `text/html`), so the app shows its 404. Else a bare 404 - a stale chunk never gets HTML. Built, other methods get 404. Single-file (`app.tsx`): every navigation gets the shell with 200.
- With a non-root Vite `base`, `api/` serves under `<base>api` and `_` calls under `<base>`; pages don't route under one yet.
- Page routes are `app/` route modules with a `default`, at the patterns their `[name]` folders and files give - a rest param's below it. Any other navigation gets the shell with 404 and the app renders it - a code route, or the nearest `Default`; other requests there get the bare 404.
- Dev skips it for Vite's requests: outside `base`, `/@vite/*`, `/@id/*`, `/@fs/*`, `/node_modules/*`, `/.expressive/*` but calls, `/__inspect`, `/__open-in-editor`, `server.proxy` prefixes, bare `?import`/`?url`/`?raw`, source files outside `public/`. Calls (`api/` and `_`) and `/api` paths never skip. A passed request that is neither file nor navigation continues to Vite's middlewares with `handle`'s headers and forwarded request. Navigations get the shell first - a `vite.config.ts` plugin serving pages from its `configureServer` middleware needs `enforce: "pre"`.

`env` - the request's bindings: [env and index.dev.ts](#env-and-indexdevts).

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

## env and index.dev.ts

`handle`'s `env` and `Current.get().env`:
- `fetch` target: the host's `env` object as is.
- Node and dev: read-only over `process.env`, `.env` files and `index.dev.ts`'s `env()` (dev). Live objects from `env()` (`DB`) always come through; strings from the shell or `.env` override `env()`'s strings (wrangler's production `vars`); `process.env` beats `.env`.

`expressive dev` reads `index.dev.ts` in place of `index.ts` when it exists; the build never does, so its imports reach no bundle. It imports `./index` (no extension - no tsconfig flag), sets `settings.env`, default-exports the settings. `env` set in `index.ts`, a `bindings` export, or no default export in `index.dev.ts` fails dev and the build.

- `env()` runs once per dev server, again only after a throw - changing it needs a restart. `null`/`undefined` binds nothing.
- `{ ...env }` and `Object.keys(env)` see only `env()`'s keys on Node and in dev - read keys by name.
- `Env` carries the keys `expressive env` declares in `env.d.ts`, plus an app's `declare module "@expressive/web" { interface Env { … } }`.
- On Node, open an app-owned database in a module instead. Workers bindings: [Fetch target](#fetch-target).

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

## .env files

- In the browser `env` reads `PUBLIC_` keys. A custom prefix: `env({ prefix: "CLIENT" })` from `@expressive/env/vite` in `vite.config.ts`, which replaces the host's.
- The same files fill `process.env` in dev, during `dev build` and at the built server's boot, for dependencies that read it - keys already set and `NODE_ENV` are left alone. `--no-env` skips this; `env` reads the files either way. Elsewhere - a script, a tool, a `--no-env` app opting back in - call `registerEnv()` from `@expressive/web/server` first.
- Mode is `NODE_ENV`, for client and server alike - `development` in dev, `production` for a build and a built server it is unset for. Files load from the working directory; a `vite.config.ts` `root` elsewhere splits the two sides.

## Vite config

Nothing is written into the project - the shell, entry and route tree are virtual under `/.expressive/`. `@expressive/web/vite` exports `expressive()` for a hand-written Vite config, hot reload included - add `inspect()` from `@expressive/inspect/vite` for the relay. Server code runs on Vite's module runner in dev, with Node's `import.meta`.
