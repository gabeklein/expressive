# Server modules (`feat/server-modules`)

Trunk for server-private `_` modules in `@expressive/dev`'s `app/`. Stacked on `feat/explicit-routes`,
which reserved `_` in `app/` for this. Does not land on `main` itself.

## Goals

- Server code a route uses sits in that route's folder, not in a distant `api/` module only it imports.
- One mechanism: a `_` module opens calls the way an `api/` plain module does - by client import.
- Never bundled for the client, never a page, never importable from another route folder.
- `api/` stays as is: HTTP routes, gates, and server code shared across the app.

## Shape

```
app/(admin)/
  index.tsx
  _/                 the folder's server half - or _.ts, with no helpers
    index.ts           default: gate; other async exports: calls
    audit.ts           helpers
  _report.ts         a named module - or _report/ with index.ts and helpers
  (claims)/ ...
```

- A `_` module is `_.ts` / `_/index.ts` (the folder's, nameless) or `_name.ts` / `_name/index.ts`
  (named). A name is a file or a folder, never both. `_/` may hold only helpers; `_name/` needs its
  `index.ts`.
- Everything else under a `_` folder is a helper: server-only, exposes nothing. A `_` name inside a `_`
  folder fails.
- A `_` module sits in a route folder or `app/` itself. One in a plain folder fails - it has no address.
- Its async exports are calls, opened by client import as in `api/`. The client imports only its calls,
  `Error` classes and types; anything else fails.
- A `_` module and its helpers are importable directly only from their own route folder and below -
  client or server. A cross-folder import fails, so `(folder)/` never appears in an import path. Shared
  server code goes in `api/`. The rule checks direct imports only; a re-export through a plain module
  opens nothing, since gates are the security boundary.
- `app/` holds no links: a link anywhere under it, file or folder, wherever it points, fails generation -
  move the files in; generation skips dotfiles, `node_modules` and tests, links among them too. Privacy
  follows a file's real path, so nothing outside `app/` is ever private and nothing under a `_` folder is
  reachable through a link. A hard link is a path of its own: one outside a `_` folder is an ordinary
  client file - importing it, `?raw` included, ships it, while inlining it as a `data:` URI fails the
  build when its bytes match a server script.
- Workers import `_` modules and `api/` as the client does - stubs, same rules.
- The guarantee covers server scripts - `.ts .tsx .js .jsx .mjs .cjs .mts .cts` files under `_` folders
  and `api/`: they never reach the client through Vite's module graph, emitted assets or asset inlining.
  The client build and every worker build fail when a `_`-folder or `api/` file would be a chunk module
  or an emitted asset, or when a server script is inlined as a base64 `data:` URI (Vite's inlining) in JS, CSS or HTML output.
  The import checks stay for their clearer messages.
- Outside it: style preprocessors that read files themselves (Less `@import (inline)` or `data-uri()`,
  `@import`, `composes`), plugins that read files and emit their own output, and `publicDir`. Other
  files in a `_` folder are kept out of chunks and emitted assets - keep server-only data in scripts.
- A `_` module is an ES module - `.ts .tsx .js .jsx .mjs .mts`; `_name.cjs` or `.cts` fails generation.
- `_name.css`, `.scss`, `.less` and other style files are plain files, not `_` modules - Sass partials
  work in `app/`. A `_` folder stays private whatever it holds.

## Gates

- A `_` module's `default` is always a gate, never a call.
- `_.ts`'s or `_/index.ts`'s default gates every call in its folder and below; a named module's gates its own calls.
- Gates run outermost first, before every call, each time - as `api/` folder gates do. Nothing is granted
  by entering a route, and nothing runs on page loads: page guards stay in the Route (`new()` or a
  required field), whose server data comes through calls.
- A gate with no calls at or below it fails: it gates nothing.
- A `_` module that breaks a rule of its own (a class gate, a gate over nothing, unparsed, named like a
  route, on `/api` or `build.assetsDir`, below params) fails the build. In dev it serves nothing: a POST
  at or below its path answers 500 naming it, and pages, other modules and `handle` keep working.
- A declared default that isn't a function at runtime refuses every call it would gate with a 500.
- `app/_.ts` or `app/_/index.ts` gates every `_` call. `api/index.ts` stays `/api`'s gate; an app that wants one
  session for both starts it from a helper the `api/` gate exports.

## Wire

- A call is `POST <route path>/<module>/<function>`; `_.ts` and `_/index.ts` have no module segment.
  `(admin)/_report.ts`'s `monthly` is `POST /admin/report/monthly`; `(admin)/_/index.ts`'s `save` is
  `POST /admin/save`.
- Pages answer GET and calls POST, so a call never shadows a page.
- `api/` keeps `/api/*`. Pages and calls must be served by one server.
- Fail the build:
  - a named module named like a static child route of its folder (`_claims` beside `(claims)/` or
    `(claims).tsx`) - both would own `/admin/claims/...`;
  - at `app/`, a module or a `_/` call named `api`, or matching `build.assetsDir`, which the host serves.
    `_` calls are served under `base`, so `base` needs no check - though pages don't route under a
    non-root `base` yet.
- Until param inheritance lands, a `_` module below a folder whose route declares params fails
  generation; a folder's rest param doesn't count.
- Leaves have no server half. A leaf's calls live in its folder's modules and take ids as arguments,
  checked like any argument.

## Later

- A folder's `_/` calls inheriting its list/detail leaf's params: `(claim)/_/index.ts`'s `save` at
  `POST /claim/7/save` beside `(claim).tsx` with `{ id: "" }`, `id` readable on the server.
- A session the host owns: one opaque `HttpOnly`, `Secure`, `SameSite=Lax` cookie shared by `api/` and `_`
  calls, a session-scoped Model, identity bound by the app, 401 handled in the router. Storage on
  Workers (signed cookie or Durable Object/KV) and rotation are open.
- The CLI host: in-process calls with no transport - is there a session?
