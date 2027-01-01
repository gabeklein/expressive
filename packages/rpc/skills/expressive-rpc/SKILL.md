---
name: expressive-rpc
description: Typed server calls for Vite apps (@expressive/rpc) - modules in api/ run on the server, the client imports them as stubs. Use when adding or debugging server calls - module rules, groups and test, values, http errors, gates and Current, client configure, server entry, giving a package's classes a client half (rpc-runtime), your own server (Bun.serve, Node), Worker/Node/Bun deploy.
---

# @expressive/rpc

Typed server calls for any Vite client build. Modules in one folder (`api/` by default) run on the server; the client imports them as usual and gets stubs that POST per call. Types come from the source - no schema, no codegen step. They are not checked at runtime: anyone can POST a call any JSON, so [validate and authorize](#limits) on the server.

An app on `@expressive/web` or `@expressive/dev` has this built in - follow that skill, add no plugin.

```bash
npm install @expressive/rpc @expressive/mvc   # the plugin needs Vite 8
```

```ts
// vite.config.ts
import { defineConfig } from "vite";
import rpc from "@expressive/rpc/vite";

export default defineConfig({ plugins: [rpc()] });   // rpc({ dir: "api", base: "/api" })
```

```ts
// api/todos.ts
import { HttpError, NotFound } from "@expressive/rpc";

export class ProOnly extends HttpError { status = 402; }

export async function done(id: string): Promise<Todo> {
  const todo = todos.find(todo => todo.id === id);
  if (!todo) throw new NotFound(`No todo ${id}.`);

  todo.done = true;
  return todo;
}
```

```ts
// src/main.ts
import { done, ProOnly } from "../api/todos";

try { await done(id) } catch (error) { if (error instanceof ProOnly) upsell() }
```

## Module rules

A server module under `dir` may export:

- `async` functions - the calls.
- `Error` subclasses - rebuilt on the client when thrown, so `instanceof` holds; message and own fields cross.
- Classes extending an export of a package's [`rpc-runtime`](#classes-from-a-package) - the client gets the class it makes. `@expressive/orm`, `sql` and `postgres` entities are such classes (`expressive-orm`).
- [Groups](#groups) - objects of calls and Error classes imported from elsewhere in `dir` - and re-exports of them.
- In an `index.ts` only, a default `Model` subclass or function - the folder's gate.

Anything else fails the build: a sync function, a value, `export *`, a non-Error class, a default outside an index. `with` and `then` are the client's - no call, module or folder takes them.

Only calls the client build imports are served. Helpers belong outside `dir` (`server/`, `shared/`), or in a module `test` leaves plain; a type a call's signature names must be importable by the client.

`dir` is relative to Vite's root and may sit outside it: `rpc({ dir: "../api/src" })` serves calls from a sibling workspace package, imported from the client by relative path. Path aliases in that package's own tsconfig resolve with Vite's `resolve: { tsconfigPaths: true }`.

### Selecting server modules

Every script under `dir` is a server module unless `test` - a RegExp or function on the path from `dir` - picks fewer:

```ts
rpc({ dir: "../api/src", test: /(^|\/)index\.ts$/ })   // indexes only
rpc({ dir: "app", test: /(^|\/)remote\.ts$/ })        // remote.ts beside client code
```

- A module `test` leaves out is plain: its exports follow no rules, and a client import of it bundles it as it is - server code and all. Client code reaches calls through server modules only.
- A plain module a server module groups or re-exports from is stubbed for those leaves alone. Its other exports stay on the server unchecked, save Error classes, which still cross. A [class from a package](#classes-from-a-package) crosses only when reached by name.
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
- An array by position also works - provisional, for the `client().api` proxy, which has no build to read names from; revisited when the client surface is pruned. `handler(tree)` knows positions only: it takes arrays and refuses an object with a 400.
- Reply: the value as JSON, 204 for `undefined`. An error: `application/problem+json` with `status`, `detail` (the message), `type` (an exported class's name, or `http:NotFound` and the like for a built-in - see [Errors](#errors)) and the error's own fields.
- A call URL is always the call's: another method replies 405, another content-type than `application/json` 415 (no body included). The JSON content-type forces a cross-origin preflight, so another origin calls only where the app answers it - CORS is the app's, in a [server entry](#server-entry) or [your own server](#your-own-server). `@expressive/dev` also refuses `Sec-Fetch-Site: cross-site`; rpc leaves it to the app.
- Parameter names are part of the wire - renaming one changes the request.

`rpc({ base: "/api" })` serves the tree under a path - `api/todos.ts` → `POST /api/todos`. Stubs send there and `handle` answers only beneath it, given the full request - for a host that routes a prefix to the server (Firebase Hosting rewrites, a shared origin).

## Values

Arguments and results cross as JSON plus what JSON loses: `Date` (an invalid one too), `BigInt`, `NaN` and `±Infinity`, `Map`, `Set`, `Uint8Array` and `ArrayBuffer` (arriving as `Uint8Array`), and `undefined` in an array - so `f(a, undefined)` keeps its default. Each goes as a one-key tagged object (`{ "$date": "2026-11-08T12:00:00.000Z" }`), so the body stays readable JSON; a plain object whose only key is a tag is escaped, so data never reads as one. The rest is `JSON.stringify`'s: `toJSON` first, `undefined` and function properties dropped, class instances as their own enumerable fields, a circular structure refused. A thrown error's own fields ride the same codec.

## Errors

`HttpError` and its subclasses map to statuses: `BadRequest` 400, `Unauthorized` 401, `PaymentRequired` 402, `Forbidden` 403, `NotFound` 404, `MethodNotAllowed` 405, `Conflict` 409, `Gone` 410, `PayloadTooLarge` 413, `UnprocessableEntity` 422, `TooManyRequests` 429, `InternalError` 500, `NotImplemented` 501, `ServiceUnavailable` 503. A 3xx status replies 400, and any other outside 400-599 replies 500, with the error's fields and its own `status` in the body - `Redirect(location, status = 302)` arrives as a `Redirect` carrying both, for the client to act on. Extend one, or set `status` on your own, to add a kind.

An exported Error class crosses by the name it is exported under - `"type": "Duplicate"` on the wire, and the rebuilt error's `name`. Its own fields ride beside `type`, `status` and `detail`; `type` and `detail` are the reply's, so an error class declaring either fails the build. `status` crosses only when the error has one. Names are app-wide: two classes exported under one name fail the build - rename at the export (`export { Taken as ClaimTaken }`); one class reached twice is fine. Keep error classes in a module both sides import (`lib/errors.ts`) and pass them to the client's `errors` to rebuild them as themselves. Any other thrown error is logged with `console.error` on the server and replies 500 - its message in dev, with a warning naming its class, a generic one in build.

## Classes from a package

Any package can give its classes a client half - a record type, a store, a queue. It opts in with an `rpc-runtime` path in its `exports` - as with `jsx-runtime`, only generated code imports it:

```json
{ "exports": { ".": "./server.js", "./rpc-runtime": "./rpc-runtime.js" } }
```

A server module may then export a class whose `extends` chain ends at a class the `rpc-runtime` exports. Its stub imports the same name from `<pkg>/rpc-runtime` and asks it for the client's class - the server's class body, fields and methods never ship. The rpc-runtime's exports are the remote bases; the package's other exports are as before.

```ts
// api/notes.ts
import { Table } from "some-store";

export class Note extends Table {
  text = "";
}

// client
import { Note } from "../api/notes";

await Note.add({ text: "Hello" });   // whatever the package's client class offers
```

The base carries one static per side:

- In `rpc-runtime`: `static client({ address, name }, send)` returns the client's class. `send(body)` is one call to `address` - through the folder's gates, [values](#values) both ways, resolving what the server's function returned.
- In the entry the server imports: `static server({ address, name })` returns the function answering each `body`. Called on the app's own class once, in no request - `Current` throws there and any `AsyncLocalStorage` reads as it did when the server loaded, so read the caller, and use a connection, in the function. What it closes over is shared by every user.

A gate guards requests to the class at its address, nothing more. Where the function reaches another of the package's classes, no gate of that one runs - the package checks access itself, by rules of the class's own, say.

```ts
// rpc-runtime.js
static client({ name }, send) {
  return class extends this {
    static find(where) { return send(where); }
  };
}

// server.js
static server() {
  return where => this.find(where);
}
```

A class is served at its module's path and its name in kebab case - `UserProfile` of `api/types.ts` at `POST /types/user-profile`, in that spelling alone. Two exports of one address fail the build, as does a class beside a module of its name.

rpc carries `body` and the answer and reads neither - an operation goes in `body`. An `rpc-runtime` that is missing or not an ES module fails the build, as does a target outside the package; a base without `client` throws when the stub loads, one without `server`, or whose `server` throws, is async or returns no function, when the server starts - under `@expressive/dev`, at the class's first request.

- Only the stub imports `rpc-runtime`. The app's own imports of the package, client code included, are untouched - a `Table` the page imports and the one behind `Note` are two classes.
- `rpc-runtime` runs in a browser: ESM, nothing server-only.
- A class extending another remote class its module exports is made by that one's client class - `class Draft extends Note` is a subclass on the client too, when `client` returns `class extends this`. A parent exported from another module is skipped for the package's base.
- A target is a file, or conditions read in order among `browser`, `module`, `import` and `default` - `development`/`production` are not, so keep the same exports under both; one naming nothing a client can load fails the build. Subpath patterns (`./*`), npm aliases, a `resolve.alias` on the package name, Vite's `dedupe` and PnP are not read.
- A linked package's `package.json` and `rpc-runtime` are watched; an installed one's are not - restart after changing them, or after a linked one gains an `rpc-runtime`.
- `send` carries values, not the package's own error classes - an error the server's function throws arrives as a plain failure unless the app exports its class.
- A base `rpc-runtime` does not export, or from an installed package without one, is as before - taken for an Error class, [checked when the server loads](#limits). An `export *` rpc cannot read through - from another package, a missing file, a non-module - counts as exporting it.
- A base may come through your own modules - by path or alias, re-exported or through `export *`. One from a linked workspace package without an `rpc-runtime` is followed too - what can't be traced there is taken for an Error. An installed package's, or any resolved inside `node_modules` (`resolve.preserveSymlinks`), is not followed.
- A package is the one in `node_modules` above the importing module, else the `package.json` of that name above where the specifier resolves.

Types are the server class's - the package's client class should honour what it can and throw by name for the rest.

### An instance a call returns

A call may return an instance of a class served, anywhere in its value - so may the function `server` returned, answering `send`. It arrives as the client's class when both sides opt in:

- Server: a `toJSON()` on the instance - only what it gives is sent, beside the class's address.
- `rpc-runtime`: a static `fromServer(value)` on the class `client` returned makes the instance.

```ts
// server.js
toJSON() { return { id: this.id, text: this.text }; }

// rpc-runtime.js
static fromServer(value) { return Object.assign(new this(), value); }
```

`fromServer` is synchronous - throw a promise to wait for something first; it is called once more when that resolves. If it rejects, or a promise is thrown again, the value arrives as `toJSON` gave it. The call's `timeout` and `signal` cover the wait.

The value arrives plain, though typed as the class, when its own class is not served - a subclass of one that is does not count - or has no `fromServer`, or the page never uses it - an import nothing uses is dropped from the build, so name the class where you need its methods. A page's own subclass is not made: `class Shown extends Note` gets a `Note`. A client can't send an instance - an argument holding one is a 400; send its id.

### One per import path

An `rpc-runtime` stands in for the path beside it: a base imported from `some-store/files` is looked up, by the same export name, in `some-store/files/rpc-runtime` - never in the root's. One file holds any number of bases, so a package with one entry needs one.

```json
{
  "exports": {
    ".": "./index.js",
    "./rpc-runtime": "./rpc-runtime.js",
    "./files": "./files.js",
    "./files/rpc-runtime": "./files.rpc-runtime.js"
  }
}
```

```ts
// api/uploads.ts
import { Bucket } from "some-store/files";   // the client's comes from "some-store/files/rpc-runtime"

export class Avatars extends Bucket {}
```

- A path without its own is as before, whatever the root has.
- A base exported from two paths: `export * from "some-store/rpc-runtime"` in the second's runtime. Likewise for a package re-exporting another's base.

## Gates and Current

An index's default Model gates every call in its folder and below. Each request builds its own instance, root first, and its `new()` refuses by throwing.

```ts
// api/index.ts
import { Model } from "@expressive/mvc";
import { Current, Unauthorized } from "@expressive/rpc";

export default class Session extends Model {
  token = "";

  protected new() {
    const token = Current.get().request.headers.get("authorization");
    if (!token) throw new Unauthorized("Sign in first.");
    this.token = token;
  }
}
```

Inside a call, `Session.get()` finds that instance; `Current.get()` is the request - `.request` (a Web `Request`), `.url`, `.cookies` - read-only, server-only. Calls one request runs share its instances, which end with the request. State meant to outlive a request is the app's: a cache or service it owns, keyed by what later requests carry (a cookie, a token).

### Function gates

An index's default may instead be a function, run before each call in its folder and below, root first. Return nothing to pass. Refuse by throwing, or by activating a Model whose `new()` fails: `if (!isAdmin()) throw new Forbidden()` - a check whose result is dropped lets the call through. Every Model it activates is this call's own: in reach of `.get()` in the call and in inner gates, waited on until ready, and destroyed when the call ends.

```ts
// api/index.ts
import { Session } from "../lib/session";   // a Model - non-Error classes cannot be exported from api/

export default () => {
  Session.new();   // its async new() verifies the token, throwing Unauthorized to refuse
};
```

- A failed `new()` refuses with its own error and status, and is not reported elsewhere.
- A Model counts when it activates during the gate or while one it activated settles, after an `await` too - `X.new()`, or `new X()` then `.set()`.
- Nothing is cached across calls - keep a costly check (verifying a token) behind a long-lived service, built at module scope: one first built inside a gate is the call's, and destroyed with it.
- Returning nothing passes. Returning a `Response`, or a fetch handler (`() => app.fetch`, called with `(request, env, ctx)`), answers instead and the call never runs - its reply goes out as is: a 2xx JSON reply resolves as the call's value, anything else rejects with an `HttpError` carrying its status. Any other return value - `true`, `false`, `null`, a Model - refuses with a logged 500 naming the gate, so `() => void Session.new()`, not `() => Session.new()`. A fetch handler that returns nothing passes.
- `Current.get().next()` wraps the call: it waits for the gate's Models (refusing if one failed), runs everything below once, and resolves with the call's reply - its error reply too, rather than rejecting. Returning nothing after it passes that reply on:

  ```ts
  export default async () => {
    const reply = await Current.get().next();
    if (reply.status >= 500) await audit(reply.status);
  };
  ```
- An index declares its gate itself: share one as `export default () => guard()`, not by exporting the import.

### Replying from a gate or route

In a gate, and in a [server entry](#server-entry)'s routes, `Current.get()` also reads the body and decides the reply:

```ts
const { json, send } = Current.get();
const event = await json(Event.parse);   // the check types it; a throw refuses with BadRequest
await send(200);                         // the reply leaves
await process(event);                    // after-work
```

- `json(check?)` parses a `application/json` or `+json` body, `undefined` when empty; anything else, invalid JSON or a throwing `check` rejects with `BadRequest` (an `HttpError` from `check` keeps its status). `text()` reads it as a string. Both cap the body at 1 MB (`PayloadTooLarge`). `request` reads the same once-buffered body, uncapped.
- `send(body?)` or `send(status, body?)` decides the reply and resolves once it has left; code after it is after-work, handed to the host's `ctx.waitUntil`. A number is a status, a `Response` the whole reply; plain objects, arrays, numbers, booleans and `null` go as JSON, a string as text, bytes, `Blob`, `FormData`, `URLSearchParams` as `Response` takes them, a `ReadableStream` or async iterable streamed, each pull in the request's scope and the async context of the `send`, a database session included, the scope open until the stream ends - so is the body of a `Response` made in a database session given a client. That reads it through a stream of its own, without the length a runtime gives a body it knows - a `fetch`ed `Response` returned as is passes untouched; send other large downloads outside the session. In no such session, a `Response`'s own stream does not hold the scope, and may be pulled outside it: query before building it. Nothing is 204. A Model, a class instance, a `Map` or a `bigint` throws - send its values. `Current.send(...)` is sugar.
- Once a gate calls `send`, nothing below it runs. A second `send`, or `setHeader` or `next` after one, throws. In a call `send`, `json`, `text` and `next` throw - a call answers with its return value.
- `background(task)` keeps the request's scope, the host and, under `settle` on a dev app's `handle`, the database session open until `task` settles. It takes a promise already started and returns nothing, in calls, gates and routes; a rejection is logged. `ctx.waitUntil` does the same. Not durable - a host that stops drops it.
- `ctx` is the host's execution context, with stand-ins where it lacks a member - `waitUntil` logs a rejection. `params` is what the host matched, `{}` in a call.
- Headers and cookies join the reply of the layer that set them - a gate's set after `await next()` reach its own reply once.

### Cookies

Declare the cookies the app uses as fields of a `Cookies` subclass - one field per cookie, its initial value the default when the request has none - and read and write them as a Model:

```ts
// lib/cookies.ts - a non-Error class cannot be exported from api/
import { Cookies } from "@expressive/rpc";

export class AppCookies extends Cookies {
  static options = { session: { maxAge: 60 * 60 * 24 * 30 } };

  session?: string = undefined;
  theme = "light";
}
```

```ts
// api/auth.ts
import { Unauthorized } from "@expressive/rpc";
import { AppCookies } from "../lib/cookies";

export async function login(user: string, password: string) {
  const session = await sessions.open(user, password);

  if (!session) throw new Unauthorized("Wrong password.");

  AppCookies.set({ session: session.id });
}

export async function logout() {
  AppCookies.set({ session: undefined });
}
```

- `AppCookies.get()` is this request's instance - one per request and class, built from its `cookie` header. A field the request lacks keeps its default. Reads see this call's writes.
- `AppCookies.set({ ... })` is sugar for `AppCookies.get().set({ ... })`. When the call replies, each field that changed goes out as `Set-Cookie`, and one set to `undefined` is removed with the path and domain it was set with. It goes out on a failure too, and a gate's `new()` can use it.
- `static options` holds per-cookie options by field: `maxAge` (seconds), `expires`, `path`, `domain`, `secure`, `httpOnly`, `sameSite`, `partitioned`. Unset ones are `HttpOnly`, `SameSite=Lax` and `Path=/`, plus `Secure` over https. Values are strings, URI-encoded on the wire.
- Reach it through `AppCookies.get()` within a call, never `get(AppCookies)` as a field - it is not in context, so that lookup fails.

Set-Cookie reaches a browser's cookie jar on its own; a cross-origin client needs `credentials: "include"` in its `transport`.

`Current` is the lower level, for adapters and libraries: `.request`, `.url`, `.cookies` (every cookie as sent, undeclared ones included), `.env` (the built server's second `fetch` argument, the plugin's `env` in dev, `{}` without; type it with `declare module "@expressive/rpc" { interface Env { API_KEY: string } }`), `.ctx` (the third) and `setHeader(name, value)` for any other reply header - the reply's own (`content-type` and the like) win; read one on the client through `configure({ reply })`.

## Client

Stubs call through a shared client, `fetch` by default:

```ts
import { configure } from "@expressive/rpc";

configure({
  base: "https://api.example.com",          // cross-origin or no `location` (Node, native)
  headers: () => ({ authorization: `Bearer ${token}` }),
  transport: request => fetch(request),     // replaces fetch - service bindings, retries
  reply: async response => {},              // sees every response
});
```

`client(options)` builds a separate one. Without a `location`, a relative `base` throws - pass an absolute one. `configure({ base })` goes in front of the plugin's `base` - an origin, not the path again. `errors: { Duplicate }` rebuilds a thrown error as the class given for its name, not a stand-in. A reply other than 2xx JSON, a 204 or `application/problem+json` - a host error page, say - rejects with an `HttpError` carrying its status and text; a test double replies `application/json` with the bare value.

For `signal` or `timeout`, call through the client's `api` tree - `api.admin.users.ban` is `ban` from `api/admin/users.ts`. Any node or call takes `.with({ signal, timeout })` for the calls under it; nested, the inner extend the outer. The tree sends arguments by position (provisional):

```ts
import { api } from "@expressive/rpc";

await api.todos.list.with({ signal: controller.signal, timeout: 10_000 })();
```

An abort rejects with the signal's reason, a timeout with a `TimeoutError`.

## Server entry

To put routes beside the calls - cookies, uploads, downloads, streams, a `scheduled` handler or Durable Object classes - write the server yourself and name it:

```ts
// vite.config.ts
export default defineConfig({ plugins: [rpc({ entry: "server.ts" })] });
```

```ts
// server.ts
import { handle } from "@expressive/rpc/calls";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);

    if (url.pathname === "/health") return Response.json({ ok: true });

    return (await handle(request)) ?? env.ASSETS.fetch(request);
  },
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {},
};

export { Room } from "./room";   // a Durable Object, say
```

- `handle(request)` answers a call and gives anything else `undefined`. Pass the request as received - under `rpc({ base })` it matches the prefix itself.
- The entry and the calls share one copy of every module, in dev and in the build.
- The entry's `fetch` runs in the request's scope, as a call does: `Current.get()` is the request and a `Cookies` subclass reads and sets cookies in any route, what it sets joining the route's response. `json`, `text` and `send` work there ([Replying](#replying-from-a-gate-or-route)); returning nothing passes on, and `next` throws. A folder's gate is the calls' - a route checks its own access.
- `vite build` bundles the entry as `dist/server/index.js`, its other exports included.
- In dev the entry's `fetch` runs on every request before Vite, with `ctx.waitUntil` logging a rejection. `env` is `rpc({ env })`'s result (say, wrangler's `getPlatformProxy().env`) plus an `ASSETS` that hands the request back to Vite.
- In Hono, `handle` is middleware - `undefined` falls through to `next()`. Hono's `mount()` would strip the prefix and wants a handler that always returns a `Response`; neither fits, so skip it:

  ```ts
  const app = new Hono<{ Bindings: Env }>();

  app.use(async (c, next) => (await handle(c.req.raw)) ?? next());
  app.get("/api/health", c => c.json({ ok: true }));
  app.notFound(c => c.env.ASSETS.fetch(c.req.raw));

  export default app;
  ```
- `@expressive/rpc/calls` is the server's: a client import fails the build, and a call to `handle` outside a server the plugin builds or runs throws. One rpc dev server per process serves it.
- `@expressive/rpc/protocol`, and `@expressive/rpc/vite`'s named exports beside the plugin, are for hosts and generated code, not app API.

## Your own server

Where the app already runs a server - Bun, Node, a Worker - the calls can live in it, and the plugin is not needed. `route(gate, children)` from `@expressive/rpc/http` is a gated layer, a plain object a path segment, a function a call; `handler(tree)` answers them:

```ts
// server/api.ts
import { route } from "@expressive/rpc/http";

export const api = route(() => void Session.new(), {
  claim: { search, create },
  admin: route(Admin, { users: { ban } }),
});
```

```ts
// server/index.ts - Bun
import { handler, scoped } from "@expressive/rpc/http";
import { api } from "./api";

const calls = handler(api, { base: "/api", errors: { Duplicate } });

Bun.serve(scoped({
  port: 8787,
  async fetch(request: Request) {
    return (await calls(request)) ?? routes(request);   // streams, uploads, files
  },
}));
```

```ts
// client
import { client } from "@expressive/rpc";
import type { api as Api } from "../server/api";

export const { api } = client<typeof Api>({ base: "/api", errors: { Duplicate } });

await api.admin.users.ban(7);
```

- `handler(tree)` gives a request that is not a call `undefined`. It knows calls by position only: the typed `api` client sends arrays, and an object body gets a 400 (provisional). `Current`, `Cookies` and gates work in its calls as under the plugin; `scoped(app)` gives the app's own routes the same scope, what they set joining their response.
- The process loads its call modules itself - a long-lived job queue, db handle or `bun:sqlite` is shared with the calls.
- Import the tree as a type only - a value import ships server code to the client. Error classes come from a module both sides import.
- In dev, proxy the base to the server: `server: { proxy: { "/api": "http://localhost:8787" } }` in `vite.config.ts`.
- A gate is a function or Model class; it runs before every call beneath it.
- After the first `handler` or `scoped`, a static `Model.get()` outside a call throws - instructions (`get(JobManager)`) and Models' own lookups are unaffected.

## Build and deploy

Under the plugin, `vite build` emits `dist/client` and `dist/server/index.js`, a self-contained bundle holding only the calls the client imported - the app's entry, or by default `export default { fetch(request, env) }`, which hands non-call requests to `env.ASSETS` when bound, else 404. `cloudflare:` imports stay external. A server-side `import()` of a bundled module is inlined, still evaluated on first use.

It runs anywhere `fetch(request)` does - Workers is one target, not the default.

- **Cloudflare Workers:** `main: "dist/server/index.js"`, `compatibility_flags: ["nodejs_compat"]` (required), `no_bundle: true`, `assets: { directory: "dist/client", binding: "ASSETS", run_worker_first: true }`.
- **Node:** `toNode(server.fetch)` from `@expressive/rpc/http` is a `(req, res, next?)` handler - `next` gets what the server answers `undefined`; serve static files yourself.
  - It mounts in Express (or Firebase Functions' `onRequest`) like any middleware: `app.use(toNode(server.fetch))`.
  - To keep `node_modules` installed rather than bundled - native or heavy packages like `pg` and `firebase-admin` - set the server environment's own externals; rpc then bundles only the calls and what you name:

    ```ts
    export default defineConfig({
      plugins: [rpc()],
      environments: { rpc: { resolve: { noExternal: [] } } },   // or ["@expressive/rpc"] to bundle rpc too
    });
    ```

- **Bun:** `Bun.serve({ port, fetch: server.fetch })`, or call it from your own `fetch` and serve `dist/client` beside it. `env.ASSETS` is unbound, so a non-call is a 404 unless your `fetch` answers it.

Use `vite build` or `createBuilder().buildApp()` - the legacy `build()` API builds the client only.

## Limits

- Argument types are compile-time only. A keyed body with an unknown name is a 400; values arrive as sent. Check them in the call, and access in a gate or the call.
- A call answers one value - stream from a route or a gate (`send`).
- Binary goes base64 inside the JSON body - fine for documents and images, not for large uploads; take those through a [server entry](#server-entry). No `Blob`, `File` or streams as arguments.
- Module state lives per isolate or process - keep shared state in a store.
- An error class extending a package's export (`extends ZodError`) is not followed; the server checks it is an `Error` at startup.
