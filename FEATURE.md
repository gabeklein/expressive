# Server modules (`feat/server-modules`)

Trunk for server-private `_` modules in `@expressive/dev`'s `app/`. Stacked on `feat/explicit-routes`,
which reserves `_` in `app/` for this. Does not land on `main` itself.

## Goals

- Server code a route uses sits beside that route, not in a distant `api/` module only it imports.
- One mechanism: a `_` module opens calls the same way an `api/` call module does, by import.
- Never bundled for the client, never routed, never reachable from another route folder.
- `api/` stays as is: HTTP routes, gates, and server code shared across the app.
- The session is ambient: the app never handles a cookie.

## Shape

- `_name.ts` in `app/` is server-private. A client import of one of its async exports becomes a
  call, as from an `api/` plain module. Anything else imported at runtime fails.
- Everything under a `_` folder is server-private - helpers a `_` module imports.
- `_.ts` or `_/index.ts` is a route folder's server half. Its `default` runs on entering the route,
  imported or not: the server-side guard and loader. Throwing denies. It may export helpers and calls
  beside it.
- A `_` module is importable only from its own folder and below. A cross-folder import fails the
  build, so `(folder)/` never appears in an import path. Shared server code goes in `api/`.

## Session

- The host issues one opaque session cookie on a request's first need: `HttpOnly`, `Secure`,
  `SameSite=Lax`, shared by `api/` routes and `_` calls. The client never sees it.
- Each request resolves its session from the cookie; a session-scoped Model tells `_` and `api/`
  code who is calling, without a gate.
- The app binds an identity to the session explicitly (sign-in, a status check). The session always
  exists; its identity is whatever the app last bound.
- A 401 is handled in the router: the nearest Route's `Catch` or `reset()`, or a redirect to sign-in.

## Wire

- `api/` keeps `/api/*`.
- Candidate: a `_` call is a POST to its page's own URL - GET is the page, POST acts on it. Calls
  inherit the page's params, lifting the "no call below a Params folder" rule.
- Several calls per page need a discriminator that can't collide with child or param routes. A static
  overlap failing the build is acceptable.

## Open

1. Helper folder name: `_/` or `_api/`; whether `_.ts` and `_/index.ts` may coexist.
2. Whether entering a route grants its calls to the session (enforced, stateful), or authorization
   stays explicit per call.
3. The discriminator for several calls on one page, and the overlap rule against child and param
   routes.
4. Session storage on Workers (signed cookie, or Durable Object/KV), rotation, and how an app binds
   identity from its auth library.
5. The CLI host: in-process calls with no transport - is there a session there?
6. Route generation: `_` modules in the routes environment, presumably stubbed like `api/`.
