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
  _index.ts          the folder's server module - default: gate; other async exports: calls
  _report.ts         a named module
  (claims)/ ...
```

- A `_` module is one file: `_index.ts` (the folder's, nameless) or `_name.ts` (named; the name is free -
  no route needed, several per folder). An ES module - `.ts .tsx .js .jsx .mjs .mts`; `.cjs`/`.cts` fail.
- No `_` folders in `app/`: any `_` folder fails generation - support code goes in `api/`. `_.ts` fails,
  pointing to `_index.ts`.
- `_name.ts` beside a `(name)/` folder fails: that folder's server module is `(name)/_index.ts`, whether or
  not it exists. Beside a leaf `(name).tsx`, or with no route of its name, it is fine.
- A `_` module sits in a route folder or `app/` itself. One in a plain folder fails - it has no address.
- Its async exports are calls, opened by client import as in `api/`. The client imports only its calls,
  `Error` classes and types; anything else fails.
- A `_` module is importable directly only from its own route folder and below - client or server. A
  build holds `index.html` to it too; dev can't, since Vite gives every module request `index.html` as
  its importer. So a
  leaf `(claim).tsx` may import a sibling `./_report`; `(route)/_index.ts` keeps a module to one route. A
  cross-folder import fails, so `(folder)/` never appears in an import path. Shared server code goes in
  `api/`. The rule checks direct imports only; a re-export through a plain module opens nothing, since
  gates are the security boundary.
- `app/` holds no links: a link anywhere under it, file or folder, wherever it points, fails generation -
  move the files in; generation skips dotfiles, `node_modules` and tests, links among them too. Privacy
  follows a file's real path, so nothing outside `app/` is ever private. A hard link is a path of its own:
  one without a `_` name is an ordinary client file - importing it, `?raw` included, ships it, while
  inlining it as a `data:` URI fails the build when its bytes match a server script.
- Workers import `_` modules and `api/` as the client does - stubs, same rules.
- The guarantee covers server scripts - `_` modules, and `.ts .tsx .js .jsx .mjs .cjs .mts .cts` files
  under `api/`: they never reach the client through Vite's module graph, emitted assets or asset
  inlining. The client build and every worker build fail when a `_` file or an `api/` file would be a
  chunk module or an emitted asset, or when a server script is inlined as a base64 `data:` URI (Vite's
  inlining) in JS, CSS or HTML output. The import checks stay for their clearer messages.
- Outside it: style preprocessors that read files themselves (Less `@import (inline)` or `data-uri()`,
  `@import`, `composes`), plugins that read files and emit their own output, and `publicDir`. Other
  `api/` files are kept out of chunks and emitted assets - keep server-only data in scripts.
- `_name.css`, `.scss`, `.less` and other style files are plain files, not `_` modules - Sass partials
  work in `app/`.

## Gates

- A `_` module's `default` is always a gate, never a call.
- `_index.ts`'s default gates every call in its folder and below; a named module's gates its own calls.
- Gates run outermost first, before every call, each time - as `api/` folder gates do. Nothing is granted
  by entering a route, and nothing runs on page loads: page guards stay in the Route (`new()` or a
  required field), whose server data comes through calls.
- A gate with no calls at or below it fails: it gates nothing.
- A `_` module that breaks a rule of its own (a class gate, a gate over nothing, unparsed, beside a
  folder of its name, calls under `/api` or `build.assetsDir`) fails the build. In dev it serves
  nothing: a call at or below its path answers 500 naming it - its gate refuses inside dispatch, so a
  `handle` that rewrites the URL reaches the refusal too - and pages, other modules, `handle` and every
  POST that isn't a call keep working. Its own calls, which have no route, are told apart by the names
  it exports, as last scanned - read from its text when it doesn't parse. While generation fails, the
  last listing's calls answer its error. Unknown: a call added since, or any call when generation broke
  before the session's first POST.
- A declared default that isn't a function at runtime refuses every call it would gate with a 500.
- `app/_index.ts` gates every `_` call. `api/index.ts` stays `/api`'s gate; an app that wants one session
  for both starts it from a function the `api/` gate exports.

## Wire

- A call is `POST <route path>/<module>/<function>`; `_index.ts` has no module segment.
  `(admin)/_report.ts`'s `monthly` is `POST /admin/report/monthly`; `(admin)/_index.ts`'s `save` is
  `POST /admin/save`.
- Pages answer GET and calls POST, so a call never shadows a page.
- `api/` keeps `/api/*`. Pages and calls must be served by one server.
- Fail the build:
  - `_claims.ts` beside a `(claims)/` folder - that folder's module is `(claims)/_index.ts`;
  - a call under `/api` beside an `api/` folder, or under `build.assetsDir`, which the host serves -
    compared on every segment, naming the folder, module or call to rename. `_` calls are served under
    `base`, so `base` needs no check - though pages don't route under a non-root `base` yet.
- Fail generation: a module or route name holding `"`, `:`, `*`, `#`, `?`, `%` or `\`, which would
  break its path.
- A `_` module in a `[name]/` folder is served at its real path: `(order)/[id]/_index.ts`'s `total` is
  `POST /order/:id/total`. Its calls and default gate read the matched params on `this`, as strings,
  through the same `thisOf()` as `api/` routes; gates above run outermost first, each with its own
  level's params - decoded, unvalidated client input. The client stub fills each param from the page's
  path as the call is made, and rejects naming the param when that page sits outside the folder;
  outside a page - a worker - a param path rejects, and a worker's stub carries no router. A static
  module whose call a param path also serves fails, unless its folder routes a page there, which the
  param never takes. A `[...name]/` folder holds no `_` module - the rest leaves its calls no path.
  A static name wins over a param, so a param never collides with `/api` or `build.assetsDir`.
- Leaves have no server half. A leaf's calls live in its folder's modules and take ids as arguments,
  checked like any argument.

## Later

- A session the host owns: one opaque `HttpOnly`, `Secure`, `SameSite=Lax` cookie shared by `api/` and `_`
  calls, a session-scoped Model, identity bound by the app, 401 handled in the router. Storage on
  Workers (signed cookie or Durable Object/KV) and rotation are open.
- The CLI host: in-process calls with no transport - is there a session?
