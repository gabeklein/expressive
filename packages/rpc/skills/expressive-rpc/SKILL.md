---
name: expressive-rpc
description: Typed server calls for Vite apps (@expressive/rpc) - modules in api/ run on the server, the client imports them as stubs. Use when adding or debugging server calls - module rules, groups and test, values, http errors, gates and Current, client configure, server entry, giving a package's classes a client half (rpc-runtime), your own server (Bun.serve, Node), Worker/Node/Bun deploy.
---

# @expressive/rpc

Typed server calls for any Vite client build. Modules in one folder (`api/` by default) run on the server; the client imports them as usual and gets stubs that POST per call. Types come from the source - no schema, no codegen step. They are not checked at runtime: anyone can POST a call any JSON, so validate arguments in the call, and authorize in the call or a [gate](#gates).

An app on `@expressive/web` or `@expressive/dev` has this built in - follow that skill, add no plugin. Its `api/` rules differ from the ones here; values, errors, function gates, `Current` and `Cookies` are the same.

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

## Files

Read one when the task is in it:

- [modules.md](modules.md) - `api/` outside Vite's root or beside client code (`dir`, `test`), grouping calls into objects, the URL and body of a call, `base`, CORS.
- [gates.md](gates.md) - a gate that awaits, wraps the call or answers it; reading a body or replying from a gate or route; reply headers; cookie options; `Current`'s `env` and `ctx`.
- [server.md](server.md) - routes, uploads, streams or a `scheduled` handler beside the calls; calls inside an existing Bun, Node or Hono server; deploying to Workers, Node or Bun.
- [classes.md](classes.md) - writing a package whose classes a client imports (`rpc-runtime`), and why an entity a call returns arrives plain.

## Module rules

A server module under `dir` may export:

- `async` functions - the calls.
- `Error` subclasses - rebuilt on the client when thrown, so `instanceof` holds; message and own fields cross.
- Classes extending an export of a package's [`rpc-runtime`](classes.md#classes-from-a-package) - the client gets the class it makes. `@expressive/orm`, `sql` and `postgres` entities are such classes (`expressive-orm`).
- [Groups](modules.md#groups) - objects of calls and Error classes imported from elsewhere in `dir` - and re-exports of them.
- In an `index.ts` only, a default `Model` subclass or function - the folder's gate.

Anything else fails the build: a sync function, a value, `export *`, a non-Error class, a default outside an index. `with` and `then` are the client's - no call, module or folder takes them. Folders are static names, no `[param]`; a module and a folder of one name fail.

Only calls the client build imports are served. Helpers belong outside `dir` (`server/`, `shared/`); a type a call's signature names must be importable by the client.

## Values

Arguments and results cross as JSON plus what JSON loses: `Date` (an invalid one too), `BigInt`, `NaN` and `±Infinity`, `Map`, `Set`, `Uint8Array` and `ArrayBuffer` (arriving as `Uint8Array`), and `undefined` in an array - so `f(a, undefined)` keeps its default. The rest is `JSON.stringify`'s: `toJSON` first, `undefined` and function properties dropped, class instances as their own enumerable fields, a circular structure refused. A thrown error's own fields cross the same way.

- No `Blob`, `File` or streams as arguments. Binary goes base64 inside the JSON body - fine for documents and images, not for large uploads; take those through a [server entry](server.md#server-entry).
- A call answers one value - stream from a route or a gate (`send`).

## Errors

`HttpError` and its subclasses map to statuses: `BadRequest` 400, `Unauthorized` 401, `PaymentRequired` 402, `Forbidden` 403, `NotFound` 404, `MethodNotAllowed` 405, `Conflict` 409, `Gone` 410, `PayloadTooLarge` 413, `UnprocessableEntity` 422, `TooManyRequests` 429, `InternalError` 500, `NotImplemented` 501, `ServiceUnavailable` 503. Extend one, or set `status` on your own, to add a kind.

- An error class crosses as itself only when a server module exports it, under that name - on the rebuilt error's `name` too. Names are app-wide: two classes exported under one name fail the build - rename at the export (`export { Taken as ClaimTaken }`); one class reached twice is fine.
- Or keep error classes in a module both sides import (`lib/errors.ts`) and pass them to the client's `errors` to rebuild them as themselves.
- Any other thrown error is logged with `console.error` on the server and replies 500 - its message in dev, with a warning naming its class, a generic one in build.
- `type` and `detail` are the reply's, so an error class declaring either fails the build. `status` crosses only when the error has one.
- `Redirect(location, status = 302)` arrives as a `Redirect` carrying both, for the client to act on. A 3xx status replies 400, and any other outside 400-599 replies 500, with the error's fields and its own `status` in the body.
- An error class extending a package's export (`extends ZodError`) is not followed; the server checks it is an `Error` at startup.

## Gates

An index's default runs before every call in its folder and below, root first, on every request. A function passes by returning nothing. It refuses by throwing, or by activating a Model whose `new()` fails - a check whose result is dropped lets the call through:

```ts
// api/index.ts
import { Session } from "../lib/session";   // a Model - non-Error classes cannot be exported from api/

export default () => {
  Session.new();   // its async new() verifies the token, throwing Unauthorized to refuse
};
```

```ts
// lib/session.ts
import { Model } from "@expressive/mvc";
import { Current, Unauthorized } from "@expressive/rpc";

export class Session extends Model {
  user = "";

  protected async new() {
    const token = Current.get().request.headers.get("authorization");
    if (!token) throw new Unauthorized("Sign in first.");
    this.user = await verify(token);
  }
}
```

- Inside a call, `Session.get()` finds the instance the gate activated; it ends with the call. State meant to outlive a request is the app's: a cache or service built at module scope, keyed by what later requests carry (a cookie, a token).
- The default may also be the Model class itself, `export default class Session extends Model` - [Model gates](gates.md#model-gates).
- `Current.get()` is the request - `.request` (a Web `Request`), `.url`, `.cookies` - read-only, server-only.

### Cookies

A `Cookies` subclass declares the cookies the app uses, one field each, its initial value the default when the request has none. Declare it outside `dir`:

```ts
// lib/cookies.ts
import { Cookies } from "@expressive/rpc";

export class AppCookies extends Cookies {
  static options = { session: { maxAge: 60 * 60 * 24 * 30 } };

  session?: string = undefined;
  theme = "light";
}
```

`AppCookies.get().session` reads this request's; `AppCookies.set({ session: id })` in a call or gate sends `Set-Cookie` with the reply, and `undefined` removes it. Cookies are `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` over https unless `options` says otherwise. Never look it up as a field with `get(AppCookies)` - it is not in context.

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

- `configure({ base })` goes in front of the plugin's `base` - an origin, not the path again. Without a `location`, a relative `base` throws - pass an absolute one.
- `client(options)` builds a separate one. `errors: { Duplicate }` rebuilds a thrown error as the class given for its name, not a stand-in.
- A cross-origin client needs `credentials: "include"` in its `transport` for cookies, and the server to answer CORS.
- A reply other than 2xx JSON, a 204 or `application/problem+json` - a host error page, say - rejects with an `HttpError` carrying its status and text; a test double replies `application/json` with the bare value.

For `signal` or `timeout`, call through the client's `api` tree - `api.admin.users.ban` is `ban` from `api/admin/users.ts`. Any node or call takes `.with({ signal, timeout })` for the calls under it; nested, the inner extend the outer. The tree sends arguments by position (provisional):

```ts
import { api } from "@expressive/rpc";

await api.todos.list.with({ signal: controller.signal, timeout: 10_000 })();
```

An abort rejects with the signal's reason, a timeout with a `TimeoutError`.

## Build

`vite build` emits `dist/client` and `dist/server/index.js`, a self-contained bundle holding only the calls the client imported. It runs anywhere `fetch(request)` does; hosts and their settings are in [Build and deploy](server.md#build-and-deploy). Use `vite build` or `createBuilder().buildApp()` - the legacy `build()` API builds the client only.

Module state lives per isolate or process - keep shared state in a store.
