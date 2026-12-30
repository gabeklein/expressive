# @expressive/rpc

## 0.7.0

### Minor Changes

- [#1001](https://github.com/gabeklein/expressive/pull/1001) [`3d51b20`](https://github.com/gabeklein/expressive/commit/3d51b20e15076bb57c36a61e5a4bfec0adb958da) An instance a call returns, of a class served from a package, arrives as the client's class. The class's `toJSON()` gives what is sent; a static `fromServer(value)` on the class its `rpc-runtime` makes builds it - throw a promise to wait first. Without either, or where the page never uses the class, it arrives as a plain value. A client can't send one - the call is refused with a 400.

- [#960](https://github.com/gabeklein/expressive/pull/960) [`943506b`](https://github.com/gabeklein/expressive/commit/943506b0b61fe64b89c158a68e0bfc417c4c6838) Add classes from a package: a package opts in with an `rpc-runtime` path in its `exports` - as with `jsx-runtime`, only generated code imports it - and a server module may then export a class extending an export of that module. The client's stub imports the base from `<pkg>/rpc-runtime`, whose `static client({ address, name }, send)` returns the client's class; the `static server({ address, name })` of the base the server imports runs once, in no request, and returns the function answering each `send` - one gated call, at the class's name in kebab case under its module. The rpc-runtime's exports are the remote bases - the package's other exports, and the app's own imports of the package, are as before.

  Fix a stub's own names colliding with a module's exports: a call or error class named `call`, `at` or `define` no longer breaks its stub.

### Patch Changes

- [#993](https://github.com/gabeklein/expressive/pull/993) [`db7407c`](https://github.com/gabeklein/expressive/commit/db7407cf30db10c66267915e47e3b3fd351dbba7) Nothing below a gate runs once it calls `send()`, awaited or not. A gate that sent a refusal without awaiting it replied with it, but the route or call below could still run. `next()` after `send()` throws.

- [#992](https://github.com/gabeklein/expressive/pull/992) [`136ee8e`](https://github.com/gabeklein/expressive/commit/136ee8e248d4e541d2d6da865f140482833e698e) An unexpected error a call or its gate throws is logged with `console.error` on the server, in dev and in a build. It was lost behind a build's generic 500. Errors the client receives by class - an `HttpError`, an exported `Error` class - are not logged, so `@expressive/dev` no longer logs an exported class `handle` throws on a call.

  An error whose fields can't be sent, such as one that refers to itself, is logged with the reason and answers a 500. Thrown by a gate or `handle`, it made the request itself fail.

- [#995](https://github.com/gabeklein/expressive/pull/995) [`c5898c1`](https://github.com/gabeklein/expressive/commit/c5898c12064a84c76d7eb4507147108de3b61c88) An error class's own field named `error` reaches the client - the class's name overwrote it. A field declared as `stack` no longer leaves the server.
- Updated dependencies [[`e65dee8`](https://github.com/gabeklein/expressive/commit/e65dee88b09694731d2a90cb3e0944005894b52d), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4)]:
  - @expressive/mvc@0.101.0

## 0.6.2

### Patch Changes

- [#949](https://github.com/gabeklein/expressive/pull/949) [`05e7c0f`](https://github.com/gabeklein/expressive/commit/05e7c0fc89bcf1f9148e264a3912d7ece4fa13d2) The built server is one file when a server module imports another lazily. A dynamic `import()` in a module under `api/`, or in anything it reaches, used to emit a second file beside `dist/server/index.js`, which a Workers deploy with `no_bundle: true` leaves behind - the call then failed there. The lazy module is now inlined.

## 0.6.1

### Patch Changes

- [#917](https://github.com/gabeklein/expressive/pull/917) [`7e49351`](https://github.com/gabeklein/expressive/commit/7e4935121984028da2d4c537d21a9d99687c57e2) The dev server loads a folder whose gate extends a Model from a pre-bundled dependency. The gate check resolved `@expressive/mvc` to Vite's optimized copy, `.vite/deps/@expressive_mvc.js?v=…`, and read that path with its query, failing with ENOENT on every page.
- Updated dependencies [[`510fe30`](https://github.com/gabeklein/expressive/commit/510fe305f29415cc0ede8ab78852f8660f11ba2d)]:
  - @expressive/mvc@0.100.0

## 0.6.0

### Minor Changes

- [#910](https://github.com/gabeklein/expressive/pull/910) [`3ab41ec`](https://github.com/gabeklein/expressive/commit/3ab41ec2a9e837ee46e986581c593bebe5e002a1) A class gate is now per request: each request builds its own instance, which ends with the request. `static ttl`, `static key()` and `install({ ttl })` are removed. Calls one request runs still share its instances, and a gate refuses by throwing from `new()`. A gate class that still declares `key` or `ttl` throws when seated. Keep state meant to outlive a request in a cache or service the app owns, keyed by what later requests carry.

  Concurrent requests no longer share a gate instance by timing, so one user's gate state never reaches another's call, and a request through folders without a gate no longer leaves their layers in memory.

- [#826](https://github.com/gabeklein/expressive/pull/826) [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b) Calls are plain REST, and `Current` is one scope per request.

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

### Patch Changes

- [#826](https://github.com/gabeklein/expressive/pull/826) [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b) `toNode` answers a request it cannot read, such as one with a malformed `Host`, with 400 - it threw out of the listener, crashing the Node server.
- Updated dependencies [[`e947b02`](https://github.com/gabeklein/expressive/commit/e947b022bb5f2155967263ccc1a96118bb76bbb5), [`7f5357b`](https://github.com/gabeklein/expressive/commit/7f5357be5e398e14c31df40604e1b1fdd4ff2e36), [`10138a9`](https://github.com/gabeklein/expressive/commit/10138a9081376ff1ffe09d1b80b74323cc92c0ea), [`bc06d57`](https://github.com/gabeklein/expressive/commit/bc06d5716887df2f2a2f0a5a101d16e8aaa51fa3), [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b), [`ee29a80`](https://github.com/gabeklein/expressive/commit/ee29a8044c2bfe03b17e55ce5d53aab491cf1900), [`e3ec763`](https://github.com/gabeklein/expressive/commit/e3ec7633195b84715596d54a659ff5bfc70dd31f), [`dcbc5fe`](https://github.com/gabeklein/expressive/commit/dcbc5fe5fea1461540ac2d948731780584bde88c)]:
  - @expressive/mvc@0.99.0

## 0.5.2

### Patch Changes

- [#845](https://github.com/gabeklein/expressive/pull/845) [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f) The JSX runtime moves from `@expressive/mvc/jsx-runtime` to `@expressive/jsx/jsx-runtime`. This covers:
  - `jsx`, `jsxs` and `jsxDEV`;
  - `Fragment`;
  - `host()` and `onElement`;
  - `childrenOf`, `isElement`, `typeOf` and `propsOf`;
  - the `JSX`, `Element` and `HostRuntime` types.

  `@expressive/mvc/jsx-runtime` becomes `@expressive/mvc/host`, keeping only the `Host` manifest and the host seams `resolver`, `methodOf` and `elements` - a custom host renames `declare module '@expressive/mvc/jsx-runtime'` and its imports of `resolver`, `methodOf` and `elements` to `@expressive/mvc/host`. `@expressive/mvc/jsx-dev-runtime` is removed. Portable components set `"jsxImportSource": "@expressive/jsx"` in place of `@expressive/mvc`.

  Every copy of `@expressive/jsx` in a realm shares one host registry, so an app that resolves two copies still has one host - and so do separately bundled apps on one page or in one process; a React app beside a dom app is not supported, and dom reports the foreign elements. A host that registers with the same `jsx` replaces its members; another `jsx` throws.

  Without a registered host, the runtime creates its own element instead of throwing "No JSX host is registered", and the introspection functions read it. `jsxDEV` marks the element with the compiler's `source`, and `onElement(hook)` reports each element as it is created.

  DOM element typing - intrinsics, events, `style`, and Model props through `LibraryManagedAttributes` - now comes from `@expressive/dom/jsx-runtime`. Apps on `@expressive/dom`, `@expressive/dev` or `@expressive/react` change nothing.

- Updated dependencies [[`03df04e`](https://github.com/gabeklein/expressive/commit/03df04efb4944132d9dbd94c321ed0adfa07e65a), [`0e07bda`](https://github.com/gabeklein/expressive/commit/0e07bda082b1a125d996236d501a202e880130f5), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`bd33e34`](https://github.com/gabeklein/expressive/commit/bd33e34af218dee798dcbca862b1ee8f21754393), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`1afeb40`](https://github.com/gabeklein/expressive/commit/1afeb40298921c57a3990a31e6ebdae5630fc152), [`3600c49`](https://github.com/gabeklein/expressive/commit/3600c493cffab48675bc6dbb4d47070a261e9942)]:
  - @expressive/mvc@0.98.0

## 0.5.1

### Patch Changes

- [#796](https://github.com/gabeklein/expressive/pull/796) [`0d6873a`](https://github.com/gabeklein/expressive/commit/0d6873a44c9e8e2bf3acf3f18fe97035c96e60f7) `send` waits for the response to drain before writing more, and cancels the body when the connection closes - a slow or gone client no longer buffers a whole streamed reply. A body that fails mid-stream aborts the response instead of ending it.

## 0.5.0

### Minor Changes

- [#774](https://github.com/gabeklein/expressive/pull/774) [`54a571e`](https://github.com/gabeklein/expressive/commit/54a571e8a6902e0baedd38fac03239024fb92b46) `Current.get().env` reads the `env` the built server's `fetch` got (the plugin's `env` in dev, `{}` without). Type it by extending the exported `Env` interface.

## 0.4.4

### Patch Changes

- Updated dependencies [[`340759c`](https://github.com/gabeklein/expressive/commit/340759c8fa3a4b2b6b759e9082f8a731ee338ac2)]:
  - @expressive/mvc@0.97.0

## 0.4.3

### Patch Changes

- Updated dependencies [[`cf2e10b`](https://github.com/gabeklein/expressive/commit/cf2e10bb021364721007bf1102c76a53e8c67f25), [`0360067`](https://github.com/gabeklein/expressive/commit/0360067d50ff09d1cd72efdd5b3ee456151bfdd3), [`6711fd8`](https://github.com/gabeklein/expressive/commit/6711fd88de99b43fbb273fa0c78ebf6c6da7b414)]:
  - @expressive/mvc@0.96.0

## 0.4.2

### Patch Changes

- Updated dependencies [[`b968a6d`](https://github.com/gabeklein/expressive/commit/b968a6d4eac9a3f2b4de09f77ca13941b9ac8294), [`829ff1c`](https://github.com/gabeklein/expressive/commit/829ff1ca06cab12636cd64c25f11805e67f09b4e)]:
  - @expressive/mvc@0.95.0

## 0.4.1

### Patch Changes

- [#721](https://github.com/gabeklein/expressive/pull/721) [`0ba15e1`](https://github.com/gabeklein/expressive/commit/0ba15e14cddaa91acb635648e6f14d5f3ab2ba0e) `handler()` and `scoped()` from `@expressive/rpc/http` work in a server the app runs itself (`Bun.serve`, Node, a Worker), with no plugin and no `install()` call. Before, `Current`, a function gate's Models and `Current` in the app's own routes failed with "Could not find Current in context" unless `install()` from `/protocol` ran first. The docs cover serving calls from your own Bun server and a `Bun.serve` deploy for the built bundle.

## 0.4.0

### Minor Changes

- [#719](https://github.com/gabeklein/expressive/pull/719) [`a6d2e6e`](https://github.com/gabeklein/expressive/commit/a6d2e6e8aed323e6e7dc74104a6bec8951d85656) `rpc({ base: "/api" })` serves the calls under a path prefix. Stubs send to it, and `handle(request)` - in the default server, the dev server or an app's entry - answers only beneath it, given the full request, so an entry no longer strips the prefix itself. `handler()` from `@expressive/rpc/http` takes the same `base`. The server-entry docs add a Hono recipe: `handle` as middleware, without `mount()` or a cast.

- [#719](https://github.com/gabeklein/expressive/pull/719) [`a6d2e6e`](https://github.com/gabeklein/expressive/commit/a6d2e6e8aed323e6e7dc74104a6bec8951d85656) The server is a tree of calls you could write by hand. `route(gate, children)` and `handler(tree, { base, errors })` from `@expressive/rpc/http` serve one without the plugin, and the plugin's own server is that same tree.

  Breaking:

  - A call's address is its place in the tree: `api/admin/users.ts#ban` posts to `/admin/users` as `ban`, where it was `/admin` as `users:ban`.
  - Builds keep readable names. `rpc({ opaque: true })` seals them.
  - An exported Error class crosses by its export name (`Duplicate`), unique across the app - two classes under one name fail the build.
  - `with` and `then` are reserved: no call, module or folder may take them.

  Client:

  - `client<T>().api` is a typed tree of calls, and the shared client's `api` backs every stub.
  - Any node or call takes `.with({ signal, timeout })` - an abort rejects with the signal's reason, a timeout with a `TimeoutError`.
  - `errors: { Duplicate }` in `client()` or `configure()` rebuilds a thrown error as that class.

  In dev, a thrown Error subclass the server does not know warns once, naming its class - a build replies "Internal error." for it.

## 0.3.0

### Minor Changes

- [#710](https://github.com/gabeklein/expressive/pull/710) [`f722198`](https://github.com/gabeklein/expressive/commit/f722198d8ae0b9fb99ad0c82e8d48c01f604085e) A folder's gate may be a function: an index's default run before each call in its folder and below. The Models it activates, and those they activate while settling, belong to that call. They are in reach of `.get()`, waited on until ready, and destroyed when it ends, and one whose `new()` fails refuses the call with its error, unreported.

- [#661](https://github.com/gabeklein/expressive/pull/661) [`35f2d80`](https://github.com/gabeklein/expressive/commit/35f2d8084dc95ca542bc3c1eedef7a4caddb74d7) A folder's gate runs per request by default: its instance ends after the last call holding it, so a logout or revoked session takes effect on the next call. `static ttl` still caches one per key, and `set(null)` on it ends it early. dev keeps its seats for 300 seconds by default, as before.

- [#712](https://github.com/gabeklein/expressive/pull/712) [`8503354`](https://github.com/gabeklein/expressive/commit/8503354dff1f64f65ec1f1d30e40c72c8fcc888b) A server module may export groups - objects of calls and Error classes imported from elsewhere in `dir` - and re-export them. Each call keeps its defining module's path, id and gates. The new `test` option narrows which modules under `dir` are server modules: the rest stay plain, stubbed only for the calls a server module groups or re-exports, and a folder's gate is the default of its index only when `test` selects it.

### Patch Changes

- Updated dependencies [[`b7be047`](https://github.com/gabeklein/expressive/commit/b7be047c229a1bcaeb7906b660261e2b64edc584)]:
  - @expressive/mvc@0.94.5

## 0.2.0

### Minor Changes

- [#662](https://github.com/gabeklein/expressive/pull/662) [`40a1ef0`](https://github.com/gabeklein/expressive/commit/40a1ef0ba97257ce936ff318b6768f600c2910e7) The server entry's `fetch` runs in the request's scope: `Current` and `Cookies` work in its routes as in a call, and the headers and cookies they set join the route's response. `scoped(app)` from `@expressive/rpc/http` does the same for a host wrapping an entry itself.

- [#663](https://github.com/gabeklein/expressive/pull/663) [`3042161`](https://github.com/gabeklein/expressive/commit/3042161db2e9c77999826f84cb9fc60a9736a3b2) The server bundle honors the app's own `environments.rpc.resolve` externals: set `noExternal` (or `external`) and dependencies stay installed instead of bundled - for a Node server with `pg` or `firebase-admin`. Without either, it still bundles everything for a Worker. The calls module is bundled either way.

### Patch Changes

- Updated dependencies [[`ea0f0c6`](https://github.com/gabeklein/expressive/commit/ea0f0c63ea5d1a689084a6bc170f47087b0c05f0)]:
  - @expressive/mvc@0.94.3

## 0.1.1

### Patch Changes

- [#651](https://github.com/gabeklein/expressive/pull/651) [`173a60c`](https://github.com/gabeklein/expressive/commit/173a60ce8245f509da4a1735c4788472dea5462e) Ship each package's agent skill in the package, at `skills/expressive-<pkg>/SKILL.md`, so the docs an agent reads match the installed version. `npx skills experimental_sync` links them into `.claude/skills/` and `.agents/skills/`; `expressive-mvc` holds the core, and each package's skill links its siblings as installed side by side. On expressive.dev the skills move to `/llm/expressive-<pkg>/`, with the old `/llm/` paths redirecting.

- [#672](https://github.com/gabeklein/expressive/pull/672) [`f0e6e70`](https://github.com/gabeklein/expressive/commit/f0e6e7033237aef547d4088e69df1ced13e6880b) Skill corrections: inspect's `caught` kinds and `site`, rpc's `Redirect` status, router's guard rejection and `Redirect` timing, dom's status, dev's hand-written Vite config needing `inspect()`, and steps linking the mvc skill.

- [#668](https://github.com/gabeklein/expressive/pull/668) [`f9eabf1`](https://github.com/gabeklein/expressive/commit/f9eabf14a39c91e069072dacbaff02657289685f) Fix the skill's frontmatter, which was invalid YAML, so skill installers skipped it.
- Updated dependencies [[`5fec34c`](https://github.com/gabeklein/expressive/commit/5fec34c05a268718f4dec2bdafd13de22264821c), [`11e3c48`](https://github.com/gabeklein/expressive/commit/11e3c48fbb1f27e80128a5209c5ad2ff099ddd64), [`173a60c`](https://github.com/gabeklein/expressive/commit/173a60ce8245f509da4a1735c4788472dea5462e)]:
  - @expressive/mvc@0.94.2

## 0.1.0

### Minor Changes

- [#644](https://github.com/gabeklein/expressive-mvc/pull/644) [`bdc4c77`](https://github.com/gabeklein/expressive-mvc/commit/bdc4c77db1ed0b52c26b0cba1ce03c306416d3d4) First release. Typed server calls for any Vite client build: `rpc()` from `@expressive/rpc/vite` turns a folder of `async` functions (`api/` by default) into client stubs and a server bundle that runs as a Cloudflare Worker or under Node through `toNode`. Ships the `HttpError` family rebuilt on the client, folder gates through an index's default Model and its `static key()`, `Cookies` - a Model of the request's cookies whose changed fields go out as `Set-Cookie` - and `Current` for the request in a call, and `configure({ base, headers, transport, reply })` for the client. `rpc({ entry })` takes the app's own server module - routes, `scheduled` and Durable Objects beside the calls, which it gets from `@expressive/rpc/calls` - runs it on the dev server and bundles it as the server. Arguments and results carry `Date`, `BigInt`, `NaN`/`Infinity`, `Map`, `Set`, `Uint8Array` and `undefined` in arrays, tagged inside plain JSON.
