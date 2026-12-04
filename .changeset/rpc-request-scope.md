---
"@expressive/rpc": minor
---

Calls are plain REST, and `Current` is one scope per request.

**Wire**

- A call is `POST <module path>/<name>` with `content-type: application/json` and a JSON object keyed by parameter name, read from the source at build: one destructured parameter is the body itself, a rest parameter one key holding an array, no parameters no body. Parameter names are part of the wire. An array by position is accepted too - provisional, for `client().api`; `handler(tree)` takes arrays only.
- The reply is the value as JSON, 204 for `undefined`, or `application/problem+json` with `status`, `detail` and a `type` naming the error class, its own fields beside. An error class declaring a `type` or `detail` field fails the build.
- A call refuses another method (405) and another content-type (415). Cross-site calls are left to the app's CORS.
- Breaking: the `x-expressive-call` header, the `{ value }` envelope and the `codec=expressive` content type are gone. A call is named by its path on every build - the plugin's `opaque` option goes. A test double answers `application/json` with the bare value.
- `call(path, name, body?, scope?)` takes a keyed body (or an array), not a required argument array. Plugin stubs call `call(path, name, body)` and no longer take `.with()` - use the `api` tree for `signal` and `timeout`.
- Stubs declare the server function's parameters, defaults included, so a stub's `length` matches the source: `set(load)` for `load(id)` builds a computed, `set(list)` for `list(page = 1)` stays a factory.
- A server module exporting a generator fails the scan. Error base classes are recognized through package re-exports.

**`Current`**

- Gains `params`, `json(check?)`, `text()`, `ctx`, `next`, `send(...)` and static `Current.send(...)`. `params` holds the matched route's params, decoded - a gate's own folder's, a call's its folder's.
- A function gate may wrap what is below it with `next()`, and answer by `send`, a returned `Response` or a returned fetch handler. Headers and cookies join the reply of the layer that set them.
- `json()` and `text()` read a body cached once and capped at 1 MB (`PayloadTooLarge` over it).
- Outside a request, `Current` throws "resolves only within a request". `ExecutionCtx` is exported.

**Errors**

- A call that throws an error with a 3xx status - `Redirect` included - replies 400, not 500, its `status` and `location` intact in the body.
- The client rejects any reply that is not 2xx JSON, 204 or problem JSON with an `HttpError` carrying its status and text - a 304 included.
- An unknown error class's dev warning says to export it from a module the client calls.

**Removed exports**

- `@expressive/rpc/protocol`: `attempt`, `classId`, `construct`, `fault`, `inFolder`, `invoke`, `locate`, `onBuild`, `registry`, `resolve`, `seated`, `seatsAlong`, `walkOf`, and the types `Call`, `Exports`, `Fault`, `Folder`, `Handle`, `Incoming`, `Invocation`, `Located`, `Match`, `Options`, `Outcome`, `Seat`, `Tier`. `dispatch` drops its `tier` argument. It gains `layer` and `bind`'s `ctx`.
- `@expressive/rpc/http`: `isCall` and `reply`; `send` and `toRequest` move to `/protocol`. `handler` takes only a tree from `route()` - the endpoint-list form and the `dev` and `seats` options go.
- `@expressive/rpc/vite`: `SCRIPT`, `locate`, `pathOf`, and the types `Extension`, `Locate`, `Located`, `Parent`, `Scan`, `Stub`. `scanModule` drops its `extension` argument. `Manifest` drops its salt, `callId`, `seal`, `byPattern`, `table` and `exports`, and makes `parentId` protected.
- `client()` no longer returns `pathOf` or `send`.
