---
"@expressive/dev": minor
---

Server code moves out of `app/` into a root `api/` folder, `index.ts` takes one `handle` middleware, and routes use plain file names with a `Params` export. Old shapes fail the dev server and the build by name - the README's "From 0.6" section maps each one.

**App shape**

- `app/` is frontend only. `remote.ts` sidecars and `remote/` folders are gone; one left under `app/` fails, naming the `api/` module to move it to. A `remote/` folder holding pages is an ordinary route.
- Plain names route in `app/` and `api/`: `about.tsx` serves `/about`, `api/hello.ts` serves `/api/hello`. A `_` name is private, with everything below it. `*.test.*`, `*.spec.*` and `.d.ts` files never route.
- In `app/`, a file is a route when it exports `default`, `Page`, `Layout`, `Loading` or `Catch`; any other module is support code. A file beside a folder whose `index` serves the same path fails.
- `(name)`, `[id]` and `[...]` names fail generation in one message naming what each became, then the plain files that route once renamed. Before upgrading, prefix every `api/` helper with `_` - a plain `api/` file is a route.

**`api/` and calls**

- `api/` serves HTTP routes under `/api`. A verb module exports `GET`, `POST`, `PUT`, `PATCH`, `DELETE` or `OPTIONS` (HEAD runs `GET`; another method is a 405 with `Allow`), or a `default` answering every method on its path and below - a returned function is a fetch handler called with `(request, env, ctx)`.
- A folder `index.ts`'s `default` is its gate, run before everything below it, unmatched paths included. Its Models are in context until the request ends; throw to refuse, return a `Response` or fetch handler to answer, `Current.get().next()` to wrap.
- Matching is exact, never backtracks; an unmatched path is a JSON 404, never the shell.
- A call module exports async functions. The client imports them as typed stubs; a call is `POST /api/<module>/<name>` with a JSON body keyed by parameter name. A call file beside a folder of its name (`api/account.ts` beside `api/account/`) runs that folder's gates.
- An `Error` subclass a call module exports rejects on the client as the same class.
- In a build, only calls the client imports are callable; in dev, every call.
- Routes read the request through `Current`: `params`, `json()`, `text()`, `send()`, `ctx`, `next`.
- Failing the dev server and the build: a module mixing verbs and calls, calls in an `index.ts`, a call below a folder with `Params`, any other runtime export, a class gate, `app/api/` or `public/api/` beside `api/`, and a client import from a verb module or a `_` helper. A call named like a route in its folder fails the build and logs on a dev save.
- In dev, an edit to a route or its helpers lands on the next request.

**Pages, routes and defaults**

- A route `default` class is route state: built before anything below renders, while the current screen holds. Its `new()` may await a call and throw `Redirect` or `NotFound`. `Layout`, the pages below and the folder's `Catch` render in its context. Its `render()` is unused - except a leaf Component `default`, which is the page.
- A rebuilt default swaps in without remounting; the replaced one is destroyed once the navigation lands. Hot updates to render, `Page` or methods keep it.
- Effects start only in the browser, never during server render or prerender.
- A function `default` taking `route` (the 0.6 entry hook) fails generation. A class `default` that is neither a Model nor a Component throws, naming its route.
- Thrown `Redirect` and `NotFound` reach the route's `Catch`; a folder `Catch` handles unmatched paths below it. Only a `Redirect` instance navigates - another error with a 3xx `status` reaches `Catch`. A `Redirect` to another origin or an unserved path loads that page in full.
- Warnings: a leaf Model `default` without `Page`, and a function index `default` that never places its children while the module or folder has content below.
- A static name wins over a param folder beside it.
- Prerendering leaves pages that throw `Redirect` or `NotFound` to the browser and counts them in the summary; a page whose Model's async `new()` rejects is skipped with a warning; a `paths()` entry matching no route warns. A page whose `default` awaits a call is not prerendered.

**Params and naming**

- `export const Params = { … }` declares a route's URL params: keys are segments in order, values set type and default. `""` or `0` is required, another string or number is the bare path's default, `[] as string[]` takes the rest.
- On a leaf, params follow its name; on a folder `index`, the whole folder moves below them. A leaf with a required param beside a folder of its name serves inside that folder.
- A number that doesn't convert or a missing required segment doesn't match - the parent's `Catch` shows a 404, and the server answers 404.
- Read with `import { Params } from "."` during render (subscribing) or while the level's `default` is built; a read elsewhere throws. `api/` verb modules declare and read `Params` the same way, across `await`.
- A defaulted bare path prerenders like a static page. Edited `Params` hot-update.

**`index.ts`, `handle`, `server.ts`, `index.dev.ts`**

- `index.ts` default-exports `config({ target, port, handle })`, with `config` from `@expressive/dev`. Any other key fails by name.
- `handle({ request, env, ctx, next })` wraps every request the host forwards - calls, routes, pages, static files. Return a `Response` to answer, nothing to pass, or wrap `next()`. It replaces `fetch` and `around`.
- The built app - `handle`, `api/`, pages and the shell - comes in two shapes: `@expressive/dev/fetch`, `{ fetch(request, env?, ctx?) }`, and `@expressive/dev/node`, a Node request listener (node target). A root `server.ts` importing one becomes the server bundle's entry, its exports kept - `{ ...app, scheduled }` for Workers, `export default app` for Bun, `createServer(handler)` on Node. On Node they serve `dist/client`; on the fetch target, `env.ASSETS`. Only the server build has them - a client import fails the build, any import fails `expressive dev`, and a `server.ts` importing neither warns. On the fetch target, `index.ts` named exports beside a `server.ts` fail the build. Without `server.ts`, the default entries are unchanged.
- `index.dev.ts`, when present, is read by `expressive dev` instead of `index.ts`: it imports the settings and sets `env()`, the bindings a host would pass. The build never reads it. `env` in `index.ts` or a `bindings` export fails.
- On Node and in dev, `handle`'s `env` and `Current.get().env` are a read-only view over `env()`, `process.env` and `.env` (was `{}`); live objects from `env()` always come through. The fetch target passes the host's `env` as is.
- `Env` from `@expressive/dev` carries the keys `expressive env` declares; augment it with `declare module "@expressive/dev" { interface Env { … } }`.
- `compose(settings)` from `/server` builds the app for tests of `handle`.

**Removed and moved exports**

- Root: `hydrate` (import it from `@expressive/dom`) and the `NotFound` component. `Redirect` and `NotFound` are now rpc's error classes, beside the other `HttpError` classes; `config`, `Settings`, `HandleArgs` and `Env` join the root.
- `/server`: `config` (now root), `AppConfig` (now `Settings`), `serve` (a `server.ts` with `createServer(handler)` over `/node`).
- `/vite`: `runDev` and `DevOptions` - run `expressive dev`, or add `expressive()` with `@expressive/dom/vite` to a hand-written config.
- The route exports `NotFound` and `Route.NotFound` - test `error instanceof NotFound` in `Catch`.
- `index.ts`'s `fetch`, `around`, `scheduled` (now in `server.ts`), `remote` and `bindings`.

**Behavior changes**

- Calls are plain REST: no `x-expressive-call` header or `{ value }` envelope; call URLs no longer depend on the build.
- Pages on every host: a GET or HEAD outside `build.assetsDir` gets its file or `<path>/index.html`, else the shell - 200 on a page route's path, 404 for a navigation no route matches, a bare 404 otherwise. A built app answers other methods with 404. Node served files and the shell for any method and path.
- On the fetch target, pages come from `env.ASSETS` by default.
- Node `^20.19.0 || >=22.12.0`, as Vite 8 requires.
- `expressive dev` loads dom hot reload. In dev, Vite's own requests skip `handle`, and a request it passes that is neither a file nor a navigation goes on to Vite's middlewares.
- In dev, errors from `api/` routes and gates show their message, and a 5xx after a `handle` that returned nothing warns to `return next()` inside the wrapper.
- A custom `index.html`'s relative links resolve from the root in dev on a nested path, as in the build.
- The generated entries resolve `@expressive/dom` and `@expressive/rpc` through dev, and the built node server imports neither, so pnpm and other isolated installs build and run with only `@expressive/dev` and `@expressive/mvc`.
