# Modules, addresses and the wire

Details beyond [SKILL.md](SKILL.md#module-rules).

## Where modules live

`dir` is relative to Vite's root and may sit outside it: `rpc({ dir: "../api/src" })` serves calls from a sibling workspace package, imported from the client by relative path. Path aliases in that package's own tsconfig resolve with Vite's `resolve: { tsconfigPaths: true }`.

### Selecting server modules

Every script under `dir` is a server module unless `test` - a RegExp or function on the path from `dir` - picks fewer:

```ts
rpc({ dir: "../api/src", test: /(^|\/)index\.ts$/ })   // indexes only
rpc({ dir: "app", test: /(^|\/)remote\.ts$/ })        // remote.ts beside client code
```

- A module `test` leaves out is plain: its exports follow no rules, and a client import of it bundles it as it is - server code and all. Client code reaches calls through server modules only.
- A plain module a server module groups or re-exports from is stubbed for those leaves alone. Its other exports stay on the server unchecked, save Error classes, which still cross. A [class from a package](classes.md#classes-from-a-package) crosses only when reached by name.
- A folder's gate is the default of its index only when `test` selects the index. A narrow `test` must keep the indexes whose gates guard the calls below them.

## Groups

```ts
// api/index.ts
import { Session } from "../lib/session";
import { search as searchClaims, create, Duplicate } from "./claim/search";
import { search as searchAttorneys } from "./attorney/search";

export type * as types from "./claim/search";        // types ride beside it

export default () => { Session.new(); };           // the gate

export async function hello() { return "hi"; }      // its own calls, as before

export const claim = { search: searchClaims, create, errors: { Duplicate } };
export const attorney = { search: searchAttorneys };
export { cleanup } from "./claim/cleanup";           // a single leaf
```

```ts
// src/main.ts
import { claim, type types } from "../api";

const found: types.Result[] = await claim.search(query);
```

- A leaf is an async function or Error class imported by name from a module under `dir`. An exported import or a re-export (`export { x } from`) is a leaf too.
- Each leaf is followed through re-exports to the module that defines it. That module's path, id and gates apply, exactly as if the client imported it directly. A group only groups.
- Keys are written out: no spread, computed key or method. Nesting has no limit, and a nested object may be a local `const`. A leaf must be an imported name. It can't be a default export, a namespace member, a function declared in the grouping module, or a module outside `dir`.

## Addressing

A call's address is its place in the tree: folders, the module - an index is its folder - then its name. `api/todos.ts#list` → `POST /todos/list`; `api/admin/users.ts#ban` → `POST /admin/users/ban`; `api/index.ts#hello` → `POST /hello`. Folders are static names only (`[param]` folders throw). A module and a folder of one name (`todos.ts` beside `todos/`), or a call named as a sibling path, fail the build.

## Wire

```
POST /todos/add
content-type: application/json

{ "title": "milk" }
```

- Body: an object keyed by parameter name, read from the source at build. One destructured parameter is the body itself; a destructured parameter beside others fails the build; a rest parameter is one key holding an array; an `undefined` argument is left out; no parameters, no body. A stub declares the source's parameters, defaults included, so its `length` matches.
- An array by position also works - provisional, for the `client().api` proxy, which has no build to read names from; revisited when the client surface is pruned. `handler(tree)` ([your own server](server.md#your-own-server)) knows positions only: it takes arrays and refuses an object with a 400.
- Reply: the value as JSON, 204 for `undefined`. An error: `application/problem+json` with `status`, `detail` (the message), `type` (an exported class's name, or `http:NotFound` and the like for a built-in - see [Errors](SKILL.md#errors)) and the error's own fields.
- A call URL is always the call's: another method replies 405, another content-type than `application/json` 415 (no body included). The JSON content-type forces a cross-origin preflight, so another origin calls only where the app answers it - CORS is the app's, in a [server entry](server.md#server-entry) or [your own server](server.md#your-own-server). `@expressive/dev` also refuses `Sec-Fetch-Site: cross-site`; rpc leaves it to the app.
- Parameter names are part of the wire - renaming one changes the request.
- A keyed body with an unknown name is a 400; values arrive as sent.
- Values JSON loses go as one-key tagged objects (`{ "$date": "2026-11-08T12:00:00.000Z" }`), so the body stays readable JSON; a plain object whose only key is a tag is escaped, so data never reads as one.

`rpc({ base: "/api" })` serves the tree under a path - `api/todos.ts` → `POST /api/todos`. Stubs send there and `handle` answers only beneath it, given the full request - for a host that routes a prefix to the server (Firebase Hosting rewrites, a shared origin).
